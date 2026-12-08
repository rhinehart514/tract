// A name short enough for a card's face or a list row. Pure; the web app and the server both use it.

// A card's name at a glance: the head of what it says, before the first aside. "Local press weekend
// roundups (Buffalo News, …)" reads "Local press weekend roundups"; "Job pages by town, role,
// employer" reads "Job pages by town". The full words stay in the card's panel and its accessible
// name. A head under two words keeps the whole, and anything still past FACE_WORDS words is cut there.
export const FACE_WORDS = 12;
export const faceName = (label: string): string => {
  const text = label.trim().replace(/\s+/g, " ");
  const quoted = /^[“"](.*)[”"]$/.exec(text);
  const body = quoted ? (quoted[1] ?? text) : text;
  const cut = /\s\(|,\s|:\s|;\s|\s[—–-]\s|\.\s/.exec(body);
  const head = cut && body.slice(0, cut.index).trim().split(" ").length >= 2 ? body.slice(0, cut.index).trim() : body;
  const words = head.split(" ");
  const short = words.length > FACE_WORDS ? `${words.slice(0, FACE_WORDS).join(" ")}…` : head.replace(/[.,;:]$/, "");
  return quoted ? `“${short}”` : short;
};
