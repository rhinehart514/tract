// Which business the words mean. Not only its whole name: a distinctive part of it, its domain, the same
// name run together or spaced apart, and a near spelling of it. A part several businesses share, or one
// that's an everyday word, is not enough: that's said, never guessed. Pure.

export interface Named {
  space: string;
  name: string;
  // Its live addresses.
  sites?: readonly string[] | undefined;
}
export interface Meant {
  // The businesses the words name, for certain.
  named: string[];
  // Words that might name one, or name several.
  unsure: { word: string; spaces: string[] }[];
  // The words that named somebody, so they aren't read again as what the sentence is about.
  used: string[];
}

// Words that are part of many names and most sentences: alone, none says which business.
const ORDINARY = new Set(
  "account agency agent ahead alert answer apps area assist audio bake bakery band bank base basket beacon bear bench best better bird bite blue board boat book books boost booth bot box brain branch brand bread breeze brick bridge bright budget bug build builder bulb bundle burger buy cab cafe calendar call camp card care cart cash cast catch cell chain chair change chart chat check chef city class clean clear click client climb clinic clock close cloud club coach coast code coffee coin collect color come community company compare connect contact content cook cool copy core corner count course cover craft crate create crew crop cross crowd crown cube cup current curve cut cycle daily dash data date day deal deck deep demo depot design desk detail dial diary digital dine direct dish dock doctor does dog dollar door dot down draft draw dream drive drop dust easy edge edit email energy engine entry event events every expert eye face fact fair family farm fast feed field file fill film find fine fire firm first fish fit five fix flag flame flash fleet flex flight flip float floor flow flower fly focus fold follow food foot force forest form forge forum found four frame free fresh friend front fruit fuel full fun fund garden gate gather gear gift give glass globe goal gold good grab grade grain graph grass great green grid ground group grow guard guess guide hall hand handy happy harbor hard have head health hear heart heat help here hero high hill hint hire hive hold home honey hook hope horse host hotel hour house hub human idea image inbox index info ink insight inside island item jet job jobs join journal jump just keep key kind king kit kitchen kits know lab labs lake lamp land lane large last launch layer lead leaf leap learn ledger left lens less letter level library life lift light like line link lion list little live load loan local lock log logic long look loop love low luck lunch made mail main make maker map maps mark market marketing mart match mate math matter meal measure media meet member memo menu mesh message meter method mile milk mill mind mine mint mirror mix mobile mode model money month moon more motion mount mouse move much music name native near need nest net network new news next nice night nine node north note notes now number ocean offer office one online only open orbit order other out over own pack page pages pair paint pal panel paper park part partner pass past path patrol pay peak pen people perfect pest pet phone photo pick piece pilot pin ping pipe pitch place plan planet plant plate play plot plug plus pocket point poll pond pool pop port portal post power press price prime print pro problem product products profile project projects proof pulse pump pure push quest quick quiet quote race radar radio rail rain raise range rank rapid rate reach read ready real record red reef remote rent repair reply report rest result review rich ride right ring rise river road rock room root rope round route row run rush safe sage sail sale sales salt same sand save scale scan scene school scope score scout screen script sea search season seat seed seek sell send sense serve service services set share sharp shelf shield shift ship shop short shot show side sight sign signal silver simple single site six size sketch skill sky sleep slice slide small smart smile snap snow soft solar solid solo sound source south space spark speak speed spend spin split spot spring sprint square stack staff stage stamp stand star start station stay steady steam steel step stock stone stop store storm story stream street strong studio study style suite summit sun super supply support sure surf swift switch sync system table tag tail take talk tap target task team tech tell ten term test text thing think thread three tide tiger time tiny tip today toggle token tone tool tools top total touch tour tower town trace track trade trail train transfer travel tree trend trial tribe trip true trust try tune turn twin two type under union unit unity up update urban use user value vault vector verse very view village visit vital voice wait wake walk walks wall want warm watch water wave way web week well west wheel white wide wild will win wind window wing wire wise wish with wolf wood word work works world wrap write yard year yellow yes young your zone about after again against all also and any are around because been before being between both but can could did does doing done down during each few for from further had has have having her here hers him his how into its just more most must not now off once only other our ours out over own same she should some such than that the their them then there these they this those through too under until very was were what when where which while who whom why will with would you yours buyer buyers customer customers sell selling launch traffic revenue money price pricing analytics solutions systems consulting partners capital ventures logistics insurance security global general first next".split(" "),
);

const plainly = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[’]/g, "'");
const squash = (s: string) => plainly(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
// "EntryPing" and "Buffalo-Projects" are two words each.
const partsOf = (s: string): string[] => plainly(s).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const single = (w: string) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const ordinary = (w: string) => ORDINARY.has(w) || ORDINARY.has(single(w));

// Hosts that are someone else's, so the name is what comes before.
const SHARED = /\.(vercel\.app|netlify\.app|github\.io|pages\.dev|workers\.dev|fly\.dev|herokuapp\.com|onrender\.com|railway\.app|web\.app|framer\.website|webflow\.io|wixsite\.com|myshopify\.com|substack\.com)$/;
const domainOf = (url: string): { host: string; root: string } | null => {
  let host: string;
  try {
    host = new URL(/^https?:/i.test(url) ? url : `https://${url.replace(/^sc-domain:/, "")}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!host.includes(".") || /^[\d.]+$/.test(host) || /^(github|gitlab|npmjs|pypi)\.(com|org)$/.test(host)) return null;
  const labels = host.split(".");
  const at = SHARED.test(host) ? 0 : labels.length > 2 && (labels.at(-2) as string).length <= 3 && (labels.at(-1) as string).length === 2 ? labels.length - 3 : labels.length - 2;
  return { host, root: labels[Math.max(0, at)] as string };
};

// One letter wrong, missing, extra or swapped; two in a long name.
const near = (a: string, b: string): boolean => {
  if (a === b) return false;
  const most = b.length >= 10 ? 2 : b.length >= 6 ? 1 : 0;
  if (!most || a[0] !== b[0] || Math.abs(a.length - b.length) > most) return false;
  let two: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min((prev[j] as number) + 1, (row[j - 1] as number) + 1, (prev[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, (two[j - 2] as number) + 1);
      row.push(d);
    }
    two = prev;
    prev = row;
  }
  return (prev[b.length] as number) <= most;
};

export const meantBy = (text: string, businesses: readonly Named[]): Meant => {
  const said = plainly(text);
  const low = said.toLowerCase();
  // Possessives are the name itself.
  const written = said.replace(/'s\b/gi, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const tokens = written.map((w) => w.toLowerCase());
  // Every run of one to four words, run together: how a name can be written.
  const runs = tokens.flatMap((_, i) => [1, 2, 3, 4].filter((n) => i + n <= tokens.length).map((n) => ({ from: i, to: i + n, joined: tokens.slice(i, i + n).join(""), words: tokens.slice(i, i + n) })));
  const named = new Set<string>();
  const taken = new Set<number>();
  const used = new Set<string>();
  const unsure = new Map<string, Set<string>>();
  const maybe = (word: string, space: string) => unsure.set(word, (unsure.get(word) ?? new Set()).add(space));
  const claim = (space: string, r: { from: number; to: number }) => {
    named.add(space);
    for (let k = r.from; k < r.to; k++) {
      taken.add(k);
      used.add(tokens[k] as string);
    }
  };

  // Its whole name, id or address.
  const forms = businesses.map((b) => {
    const domains = (b.sites ?? []).flatMap((u) => domainOf(u) ?? []);
    const whole = [...new Set([b.name, b.space, ...domains.map((d) => d.root).filter((r) => !ordinary(r))].map(squash))].filter((f) => f.length > 2);
    return { b, whole, hosts: domains.map((d) => d.host) };
  });
  for (const { b, whole, hosts } of forms) {
    const host = hosts.find((h) => new RegExp(`(^|[^a-z0-9-])(www\\.)?${h.replace(/\./g, "\\.")}($|[^a-z0-9-])`).test(low));
    if (host) {
      named.add(b.space);
      for (const w of host.split(".")) used.add(w);
    }
    for (const r of runs) {
      if (!whole.includes(r.joined) && !whole.includes(r.words.map(single).join(""))) continue;
      // A name that is one everyday word counts when it's written as a name, or is all that was said.
      if (r.words.length === 1 && ordinary(r.joined) && !(tokens.length === 1 || (r.from > 0 && /^[A-Z]/.test(written[r.from] as string)))) {
        maybe(r.joined, b.space);
        continue;
      }
      claim(b.space, r);
    }
  }
  // A near spelling of the whole name.
  for (const r of runs) {
    // One everyday word is never a misspelt name; several together can be.
    if (r.words.some((_, k) => taken.has(r.from + k)) || (r.words.length === 1 && ordinary(r.joined))) continue;
    const close = forms.filter((f) => f.whole.some((w) => near(r.joined, w)));
    if (close.length === 1) claim((close[0] as (typeof forms)[number]).b.space, r);
    else for (const f of close) maybe(r.joined, f.b.space);
  }
  // A part of a name.
  const owners = new Map<string, Set<string>>();
  for (const b of businesses)
    for (const p of new Set([...partsOf(b.name), ...partsOf(b.space)])) if (p.length >= 4) owners.set(p, (owners.get(p) ?? new Set()).add(b.space));
  tokens.forEach((t, i) => {
    if (taken.has(i) || t.length < 4) return;
    const exact = [t, single(t)].find((w) => owners.has(w));
    const part = exact ?? (ordinary(t) ? undefined : [...owners.keys()].find((p) => !ordinary(p) && near(t, p)));
    if (!part) return;
    const spaces = [...(owners.get(part) as Set<string>)];
    // Already named in full: its parts add nothing, and a shared one means that same business.
    if (spaces.some((s) => named.has(s))) {
      used.add(t);
      return;
    }
    if (spaces.length === 1 && !ordinary(part)) claim(spaces[0] as string, { from: i, to: i + 1 });
    else if (!STOPS.has(part)) for (const s of spaces) maybe(t, s);
  });
  return {
    named: businesses.map((b) => b.space).filter((s) => named.has(s)),
    unsure: [...unsure].flatMap(([word, spaces]) => ([...spaces].some((s) => named.has(s)) ? [] : [{ word, spaces: [...spaces] }])),
    used: [...used],
  };
};
// Words so common that saying they might be a business would be noise.
const STOPS = new Set("about after also been best could from have here just like more most next only other over some than that their them then there these they this those very what when where which will with would your work today week year find make need want".split(" "));
