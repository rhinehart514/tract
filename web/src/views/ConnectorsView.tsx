// What agents can use: what's connected, finding more, and connecting it with a person's yes. All of it
// is looked at and said through the protocol (kind capability, the acts connect, find-capability and
// disconnect), so an agent does the same things the same way (docs/adr/0043). Two things aren't: the
// tools Claude Code already has, and a secret, which is typed here and never said.

import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Connector } from "@core/types.ts";
import type { Thing } from "@protocol/types.ts";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { askId, client, useLook } from "@/lib/protocol";
import { keys } from "@/lib/queries";
import { brandAt, brandOf, type BrandId } from "@core/brands.ts";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";

const ADD_URL = "https://claude.ai/settings/connectors";

// ---- asking

interface Waiting {
  space: string;
  at: string;
  digest: string;
  shows: string;
}
type Said = { done: string } | { waiting: Waiting };
const ask = async (space: string, act: string, input: Record<string, unknown>): Promise<Said> => {
  const [r] = await (await client()).say({ id: askId(), space, is: "want", act, input });
  if (!r) throw new Error("Tract gave no answer.");
  if (r.was === "refused" || r.was === "stale") throw new Error(r.says);
  if (r.was === "waiting") return { waiting: { space, at: r.at, digest: r.digest, shows: r.plan.shows } };
  return { done: "says" in r ? (r.says ?? "") : "" };
};

function Problem({ error }: { error: Error | null }) {
  return error ? (
    <p role="alert" className="text-sm break-words text-destructive">
      {error.message}
    </p>
  ) : null;
}

// The whole plan, read before the one button that agrees to it.
function Plan({ waiting, onDone }: { waiting: Waiting; onDone: (says: string) => void }) {
  const answer = useMutation({
    mutationFn: async (yes: boolean) => {
      const r = await (await client()).answer(waiting, yes);
      if (r.was !== "done") throw new Error("says" in r ? r.says : "It wasn't taken.");
      return r.says ?? "";
    },
    onSuccess: onDone,
  });
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground">{waiting.shows}</p>
      <Problem error={answer.error} />
      {/* An answer is given once: after one that didn't work, there's only closing it. */}
      {answer.error ? (
        <Button size="sm" variant="ghost" className="-ml-2" onClick={() => onDone("")}>
          Close
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate(true)}>
            Yes, connect it
          </Button>
          <Button size="sm" variant="ghost" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
            No
          </Button>
        </div>
      )}
    </div>
  );
}

// ---- one thing that's connected

interface Data {
  id: string;
  type: string;
  from: string;
  may: string;
  where: string[] | null;
  secret?: { name: string; set: boolean };
  why?: string;
  definition?: Record<string, unknown> & { reads?: string[]; for?: string[] };
  tools?: { name: string; reads: boolean; could?: boolean }[];
}
const dataOf = (t: Thing): Data => t.data as unknown as Data;
// By what it was named, then by where it is.
const brandFor = (name: string, where: unknown): BrandId | null => brandOf(name) ?? (typeof where === "string" ? brandAt(where) : null);
const KIND: Record<string, string> = { mcp: "Server", api: "API", cli: "Program", skill: "Skill", site: "Site", pack: "Pack", claude: "From Claude", tract: "Built in" };

function SecretField({ id, name, set }: { id: string; name: string; set: boolean }) {
  const [value, setValue] = useState("");
  const save = useMutation({ mutationFn: () => api.secret(id, name, value), onSuccess: () => setValue("") });
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex gap-2">
        <Input type="password" autoComplete="off" aria-label={`Secret ${name}`} placeholder={set ? `${name} is set. Type to replace it` : name} value={value} onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" variant="outline" disabled={value.length < 6 || save.isPending}>
          Save
        </Button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}

function Detail({ at }: { at: string }) {
  const look = useLook({ at });
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const t = look.seen?.thing;
  const d = t ? dataOf(t) : null;
  const could = d?.tools?.filter((x) => x.could).map((x) => x.name) ?? [];
  const act = useMutation({
    mutationFn: ({ name, input, space }: { name: string; input: Record<string, unknown>; space: string }) => ask(space, name, input),
    onSuccess: (r) => setWaiting("waiting" in r ? r.waiting : null),
  });
  if (look.error && !d) return <Problem error={look.error} />;
  if (!t || !d) return <Skeleton className="h-16 w-full rounded-tile" />;
  // Connected for one business without saying which: it was asked there, so it's asked there again.
  const space = d.where !== null && !d.definition?.for ? (d.where[0] ?? "~") : "~";
  const connected = d.definition !== undefined;
  return (
    <div className="space-y-3 pb-3">
      <p className="text-xs break-words text-muted-foreground">
        {d.from}. {d.may}
      </p>
      {d.why && <p className="text-xs break-words text-destructive">{d.why}</p>}
      {d.secret && <SecretField id={d.id} name={d.secret.name} set={d.secret.set} />}
      {d.tools && d.tools.length > 0 && (
        <ul className="max-h-56 overflow-y-auto">
          {d.tools.map((x) => (
            <li key={x.name} className="flex items-baseline justify-between gap-3 py-1 text-xs">
              <span className="min-w-0 font-mono break-all text-foreground">{x.name}</span>
              {d.type !== "tract" && <span className="shrink-0 text-muted-foreground">{x.reads ? "Reads" : "Asks first"}</span>}
            </li>
          ))}
        </ul>
      )}
      <Problem error={act.error} />
      {waiting ? (
        <Plan waiting={waiting} onDone={() => setWaiting(null)} />
      ) : (
        connected && (
          <div className="flex flex-wrap gap-2">
            {could.length > 0 && d.definition && (
              <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ name: "connect", space, input: { ...d.definition, reads: [...(d.definition?.reads ?? []), ...could] } })}>
                Let agents read without asking
              </Button>
            )}
            <Button size="sm" variant="ghost" className="-ml-2" disabled={act.isPending} onClick={() => act.mutate({ name: "disconnect", space: "~", input: { id: d.id } })}>
              Disconnect
            </Button>
          </div>
        )
      )}
    </div>
  );
}

function Capability({ t }: { t: Thing }) {
  const [open, setOpen] = useState(false);
  const d = dataOf(t);
  const quiet = t.state?.tone === "good" || t.state?.tone === "quiet";
  return (
    <li>
      <button type="button" className="flex w-full items-center gap-3 rounded-item py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <LogoTile brand={brandFor(t.name, d.definition?.url ?? d.from)} name={KIND[d.type] ?? d.type} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{t.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {KIND[d.type] ?? d.type}
            {!quiet && <span className={t.state?.tone === "bad" ? "text-destructive" : "text-warning"}> · {t.state?.label}</span>}
          </span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", open && "rotate-180")} />
      </button>
      {open && <Detail at={t.at} />}
    </li>
  );
}

// ---- the tools Claude Code already has

const noteOf = (c: Connector): string => {
  if (c.status === "needs-auth") return "Sign in to Claude to use it";
  if (c.status === "failed") return "Didn't connect. Check it in Claude.";
  if (c.reads === 0) return "Can't be limited to reading";
  return c.on ? "Claude can read it" : "From Claude";
};
function ClaudeTools({ product, onChanged }: { product: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const key = keys.connectors(product);
  // Asking Claude for its tools is slow: only on open, not on focus.
  const query = useQuery({ queryKey: key, queryFn: () => api.connectors(product).then((l) => [...l].sort((a, b) => Number(b.on) - Number(a.on))), refetchOnWindowFocus: false });
  const toggle = useMutation({
    mutationFn: ({ c, on }: { c: Connector; on: boolean }) => api.connect(product, c.name, on),
    onSuccess: (l) => {
      qc.setQueryData(key, (prev: Connector[] | undefined) => prev?.map((x) => l.find((y) => y.name === x.name) ?? x) ?? l);
      onChanged();
    },
  });
  if (query.isPending) return <Skeleton className="h-11 w-full rounded-tile" />;
  return (
    <>
      <Problem error={query.error ?? toggle.error} />
      <ul className="divide-y divide-border">
        {query.data?.map((c) => (
          <li key={c.name} className="flex items-center gap-3 py-2.5">
            <LogoTile brand={brandOf(c.label) ?? brandOf(c.name)} name={c.label} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{c.label}</span>
              <span className="block text-xs text-muted-foreground">{c.on && c.says ? c.says : noteOf(c)}</span>
            </span>
            {c.status === "needs-auth" ? (
              <Button size="sm" variant="ghost" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
                Sign in <ArrowUpRight />
              </Button>
            ) : (
              <Switch aria-label={`Let Claude read ${c.label} for this product`} checked={c.on} disabled={c.status !== "connected" || c.reads === 0 || toggle.isPending} onCheckedChange={(on) => toggle.mutate({ c, on })} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

// ---- finding and adding

const TYPES = [
  { value: "mcp", label: "Server" },
  { value: "api", label: "API" },
  { value: "cli", label: "Program" },
  { value: "skill", label: "Skill" },
  { value: "site", label: "Site" },
];
interface Draft {
  kind: string;
  name: string;
  // An address, a command, a program or a folder, by kind.
  where: string;
  // An API's requests or a program's commands, one a line. "read:" in front of one that only reads.
  list: string;
  secret: string;
}
const EMPTY: Draft = { kind: "mcp", name: "", where: "", list: "", secret: "" };
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const words = (s: string) => s.match(/"[^"]*"|\S+/g)?.map((w) => w.replace(/^"|"$/g, "")) ?? [];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
const inputOf = (d: Draft): Record<string, unknown> => {
  const base = { id: slug(d.name), name: d.name.trim(), kind: d.kind };
  const env = d.secret.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const secret = d.secret ? { secret: { name: d.secret, ...(d.kind === "cli" || (d.kind === "mcp" && !/^https?:/i.test(d.where)) ? { env } : {}) } } : {};
  if (d.kind === "mcp") return { ...base, ...secret, ...(/^https?:/i.test(d.where) ? { url: d.where.trim() } : { command: words(d.where) }) };
  if (d.kind === "api")
    return { ...base, ...secret, url: d.where.trim(), allow: lines(d.list).map((l) => ((p) => ({ method: (p[0] ?? "").toUpperCase(), path: p[1] ?? "" }))(l.split(/\s+/))) };
  if (d.kind === "cli")
    return { ...base, ...secret, program: d.where.trim(), commands: lines(d.list).map((l) => ((reads, w) => ({ run: words(w.replace(/\s*\.\.\.$/, "")), ...(reads ? { reads: true } : {}), ...(w.endsWith("...") ? { values: true } : {}) }))(l.startsWith("read:"), l.replace(/^read:\s*/, ""))) };
  if (d.kind === "skill") return { ...base, path: d.where.trim() };
  return { ...base, ...secret, url: d.where.trim() };
};
const WHERE: Record<string, string> = { mcp: "Address, or the command to run", api: "Where the API starts", cli: "Program", skill: "Folder or file", site: "Address" };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Add({ start, product, productName, onClose }: { start: Draft; product: string; productName: string; onClose: () => void }) {
  const [d, setD] = useState(start);
  const [all, setAll] = useState("all");
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  const go = useMutation({
    mutationFn: () => ask(all === "all" ? "~" : product, "connect", inputOf(d)),
    onSuccess: (r) => ("waiting" in r ? setWaiting(r.waiting) : onClose()),
  });
  if (waiting) return <Plan waiting={waiting} onDone={onClose} />;
  const listed = d.kind === "api" || d.kind === "cli";
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        go.mutate();
      }}
    >
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl label="What it is" options={TYPES} value={d.kind} onValueChange={(kind) => setD((x) => ({ ...x, kind }))} />
      </div>
      <Field label="Name">
        <Input value={d.name} onChange={set("name")} />
      </Field>
      <Field label={WHERE[d.kind] ?? "Where"}>
        <Input value={d.where} onChange={set("where")} />
      </Field>
      {listed && (
        <Field label={d.kind === "api" ? "Requests it may make, one a line" : "Commands it may run, one a line"}>
          <Textarea className="min-h-20 font-mono" value={d.list} onChange={set("list")} placeholder={d.kind === "api" ? "GET /items/*\nPOST /items" : "read: issue list\nissue create ..."} />
        </Field>
      )}
      {d.kind !== "skill" && (
        <Field label="Secret it needs, by name">
          <Input value={d.secret} onChange={set("secret")} />
        </Field>
      )}
      <SegmentedControl
        label="Which businesses"
        options={[
          { value: "all", label: "Every business" },
          { value: "one", label: productName },
        ]}
        value={all}
        onValueChange={setAll}
      />
      <Problem error={go.error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={!slug(d.name) || !d.where.trim() || (listed && !d.list.trim()) || go.isPending}>
          See what it may do
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface Match {
  type: string;
  name: string;
  says: string;
  connect: Record<string, unknown>;
}
const matchesOf = (says: string): Match[] =>
  says.split("\n").flatMap((l): Match[] => {
    const m = /^- (\S+) \| ([^|]*) \| ([^|]*) \| (\{.*\})$/.exec(l);
    if (!m) return [];
    try {
      return [{ type: m[1] ?? "", name: m[2] ?? "", says: m[3] ?? "", connect: JSON.parse(m[4] ?? "{}") as Record<string, unknown> }];
    } catch {
      return [];
    }
  });
const draftOf = (m: Match): Draft => {
  const c = m.connect as { kind?: string; url?: string; command?: string[]; program?: string; path?: string };
  return { ...EMPTY, kind: c.kind ?? "mcp", name: (m.name.split("/").at(-1) ?? m.name).slice(0, 40), where: c.url ?? c.command?.join(" ") ?? c.program ?? c.path ?? "" };
};

function Find({ product, onPick }: { product: string; onPick: (d: Draft) => void }) {
  const [text, setText] = useState("");
  const find = useMutation({
    mutationFn: async () => {
      const r = await ask(product, "find-capability", { words: text.trim() });
      return "done" in r ? r.done : "";
    },
  });
  const found = find.data === undefined ? null : matchesOf(find.data).filter((m) => m.type !== "here");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) find.mutate();
  };
  return (
    <div className="space-y-2">
      <form className="flex gap-2" onSubmit={submit}>
        <Input aria-label="Find more" placeholder="Find more: calendar, payments, a CRM" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" disabled={!text.trim() || find.isPending}>
          {find.isPending ? "Looking" : "Find"}
        </Button>
      </form>
      <Problem error={find.error} />
      {found && found.length === 0 && <p className="text-xs text-muted-foreground">Nothing matched.</p>}
      {found && found.length > 0 && (
        <ul className="divide-y divide-border">
          {found.map((m) => (
            <li key={`${m.type} ${m.name}`} className="flex items-center gap-3 py-2">
              <LogoTile brand={brandFor(m.name.split("/").at(-1) ?? m.name, m.connect.url)} name={KIND[m.type] ?? m.type} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{m.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {KIND[m.type] ?? m.type} · {m.says}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => onPick(draftOf(m))}>
                Connect
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ConnectorsView({ product, productName, onChanged }: { product: string; productName: string; onChanged: () => void }) {
  const look = useLook({ at: "~", kind: "capability", limit: 200 });
  const [adding, setAdding] = useState<{ draft: Draft; n: number } | null>(null);
  const add = (draft: Draft) => setAdding((a) => ({ draft, n: (a?.n ?? 0) + 1 }));
  const all = look.seen?.groups.find((g) => g.kind === "capability")?.things ?? [];
  // Claude's own are below, each with its switch; what's built in goes last.
  const mine = all.filter((t) => dataOf(t).type !== "claude").sort((a, b) => Number(dataOf(a).type === "tract") - Number(dataOf(b).type === "tract"));
  return (
    <div className="space-y-4 px-6 pt-2 pb-5">
      <section>
        <Problem error={look.error} />
        {!look.seen && !look.error ? (
          <Skeleton className="h-11 w-full rounded-tile" />
        ) : (
          <ul className="divide-y divide-border">
            {mine.map((t) => (
              <Capability key={t.at} t={t} />
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2">
        {adding ? (
          <Add key={adding.n} start={adding.draft} product={product} productName={productName} onClose={() => setAdding(null)} />
        ) : (
          <>
            <Find product={product} onPick={add} />
            <Button size="sm" variant="ghost" className="-ml-2" onClick={() => add(EMPTY)}>
              Add by address
            </Button>
          </>
        )}
      </section>
      <section>
        <div className="-mx-4">
          <SectionLabel>From Claude</SectionLabel>
        </div>
        <ClaudeTools product={product} onChanged={onChanged} />
        <Button size="sm" variant="ghost" className="-ml-2" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
          Add a tool in Claude <ArrowUpRight />
        </Button>
      </section>
    </div>
  );
}
