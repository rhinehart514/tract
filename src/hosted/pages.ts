// The gate's own pages: coming in, and who else may. Everything else a person sees is the app.
// The look is the app's (DESIGN.md), in the few lines these need.

import { randomBytes } from "node:crypto";
import { KEPT_DAYS } from "./shelf.ts";

const safe = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
:root{--ink:#171717;--quiet:#6b7076;--line:#e3e5e9;--ground:#eceef1;--field:#f7f8fa;--bad:#a3342c;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:var(--ground);color:var(--ink);font:14px/1.5 Geist,Inter,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;padding:48px 20px}
main{max-width:640px;margin:0 auto;display:grid;gap:16px}h1{font-size:24px;font-weight:500;letter-spacing:-.02em;margin:0}h2{font-size:16px;font-weight:500;margin:0}
p{margin:0}.quiet{color:var(--quiet)}section{background:#fff;border-radius:18px;padding:20px;box-shadow:0 1px 2px #0000000d,0 4px 16px #0000000a;display:grid;gap:12px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
button,.pill{font:inherit;border:0;border-radius:999px;padding:8px 16px;background:#f0f1f4;color:var(--ink);cursor:pointer;text-decoration:none;display:inline-block;min-height:40px}
button.solid{background:var(--ink);color:#fff}button.bad{color:var(--bad)}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid #3d7bf7;outline-offset:2px}
input,select{font:inherit;border:1px solid var(--line);background:var(--field);border-radius:14px;padding:8px 12px;min-height:40px;min-width:0;flex:1 1 160px;color:inherit}
form{display:flex;gap:8px;flex-wrap:wrap}label{display:contents}ul{list-style:none;margin:0;padding:0;display:grid}li{border-top:1px solid var(--line);padding:12px 0;display:grid;gap:4px}li:first-child{border-top:0;padding-top:0}
header .pill,#out button{background:#fff}#made{display:grid;gap:8px}#made[hidden]{display:none}.row{display:flex;justify-content:space-between;align-items:center;gap:12px}code,pre{font:12px/1.6 ui-monospace,monospace}pre{background:var(--field);border-radius:14px;padding:12px;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
summary{cursor:pointer;color:var(--quiet)}[hidden]{display:none}.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
`;

export interface Page {
  html: string;
  csp: string;
}
const page = (title: string, body: string, script = ""): Page => {
  const nonce = randomBytes(16).toString("base64");
  return {
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title><style nonce="${nonce}">${CSS}</style></head><body><main>${body}</main>${script ? `<script nonce="${nonce}">${script}</script>` : ""}</body></html>`,
    csp: `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  };
};

export const outsidePage = (says = "Open the sign-in link you were given. It works once, for an hour."): Page => page("Cofork", `<h1>Cofork</h1><section><h2>You’re not signed in</h2><p class="quiet">${safe(says)}</p></section>`);

// The link's secret is after the #, which a browser never sends, so it's in nobody's logs.
export const enterPage = (): Page =>
  page(
    "Sign in to Cofork",
    `<h1>Cofork</h1><section><h2>Open your workspace</h2><p class="quiet" id="says">This signs you in on this browser for 30 days.</p><form id="f"><button class="solid">Sign in</button></form></section>`,
    `const f=document.getElementById("f"),says=document.getElementById("says"),link=location.hash.slice(1);history.replaceState(null,"","/enter");
f.onsubmit=async e=>{e.preventDefault();const r=await fetch("/enter",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({link})}).catch(()=>null);if(r&&r.ok)location.replace("/");else says.textContent=r?(await r.json()).says:"It couldn’t be reached. Try again.";};`,
  );

export const workspacePage = (w: { id: string; name: string }, origin: string): Page =>
  page(
    `${w.name} · Cofork`,
    `<header><h1>${safe(w.name)}</h1><a class="pill" href="/">Open Cofork</a></header>
<section><h2>Connect an agent</h2><p class="quiet">It can look, and add to the record. It can’t say yes to anything for you.</p>
<form id="add"><label><span class="vh">What to call it</span><input name="name" required maxlength="60" placeholder="Claude Code on my laptop"></label><label><span class="vh">Which business</span><select name="space"></select></label><button class="solid">Connect</button></form>
<div id="made" hidden><p>Run one of these where the agent works. The key is shown once.</p><p class="quiet">Claude Code</p><pre id="claude"></pre><p class="quiet">Codex</p><pre id="codex"></pre></div></section>
<section><h2>Who has access</h2><ul id="who"><li class="quiet">Looking…</li></ul></section>
<section><h2>Your data is yours</h2><p class="quiet">One file with everything here, which you can read, keep, or open in Cofork on your own computer.</p><p><a class="pill" href="/workspace/export" download>Download everything</a></p></section>
<section><h2>Delete this workspace</h2><p class="quiet">Everyone loses access at once, agents too. It’s all erased ${KEPT_DAYS} days later, and until then it can be brought back.</p>
<form id="del"><label><span class="vh">Type the workspace’s name to delete it</span><input name="name" required placeholder="Type ${safe(w.name)}" autocomplete="off"></label><button class="bad">Delete</button></form></section>
<form id="out"><button>Sign out</button></form><p id="says" role="status"></p>`,
    `const $=i=>document.getElementById(i),url=${JSON.stringify(`${origin}/w/${w.id}/mcp`).replaceAll("<", "\\u003c")};
const el=(t,x,c)=>{const e=document.createElement(t);if(x)e.textContent=x;if(c)e.className=c;return e};
const ask=async(path,body)=>{$("says").textContent="";const r=await fetch(path,body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{}).catch(()=>null);const j=r?await r.json().catch(()=>({})):{};if(!r||!r.ok){$("says").textContent=j.says||"That didn’t work. Try again.";return null}return j};
const draw=async()=>{const d=await ask("/workspace/access");if(!d)return;const s=document.querySelector("select"),was=s.value;s.replaceChildren(...d.products.map(p=>{const o=el("option",p.name);o.value=p.id;return o}),(()=>{const o=el("option","Every business");o.value="";return o})());if([...s.options].some(o=>o.value===was)&&was)s.value=was;
$("who").replaceChildren(...(d.access.length?d.access.map(a=>{const li=el("li"),row=el("div","","row");row.append(el("strong",a.name));if(a.endedAt)row.append(el("span","Ended","quiet"));else{const b=el("button","End access","bad");b.setAttribute("aria-label","End access for "+a.name);b.onclick=async()=>{if(await ask("/workspace/access/"+encodeURIComponent(a.key)+"/end",{}))draw()};row.append(b)}
const det=el("details");det.append(el("summary","What it read and said"));det.ontoggle=async()=>{if(!det.open||det.children.length>1)return;const t=await ask("/workspace/access/"+encodeURIComponent(a.key));if(t)det.append(el("pre",t.trail.map(x=>x.at.slice(0,16)+"  "+x.did+" "+x.what).join("\\n")||"Nothing yet."))};
li.append(row,el("p",a.says,"quiet"),det);return li}):[el("li","No agent has access yet.","quiet")]))};
$("add").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),sp=f.get("space"),d=await ask("/workspace/access",{name:f.get("name"),spaces:sp?[sp]:null});if(!d)return;$("claude").textContent='claude mcp add --transport http cofork '+url+' --header "Authorization: Bearer '+d.token+'"';$("codex").textContent='export COFORK_KEY='+d.token+'\\ncodex mcp add cofork --url '+url+' --bearer-token-env-var COFORK_KEY';$("made").hidden=false;e.target.reset();draw()};
$("del").onsubmit=async e=>{e.preventDefault();if(await ask("/workspace/delete",{name:new FormData(e.target).get("name")}))location.replace("/")};
$("out").onsubmit=async e=>{e.preventDefault();if(await ask("/leave",{}))location.replace("/")};draw();`,
  );
