// When something runs on its own, in words: the common shapes, and as written for the rest.
export const whenWords = (cron: string): string => {
  const [m = "", h = "", d = "", mo = "", w = ""] = cron.trim().split(/\s+/);
  const clock = (hh: number, mm: number) => `${hh % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${hh < 12 ? "am" : "pm"}`;
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const every = (x: string) => /^\*\/(\d+)$/.exec(x)?.[1];
  if (d === "*" && mo === "*" && w === "*") {
    if (cron.trim() === "* * * * *") return "Every minute";
    if (every(m) && h === "*") return `Every ${every(m)} minutes`;
    if (/^\d+$/.test(m) && h === "*") return "Every hour";
    if (/^\d+$/.test(m) && every(h)) return `Every ${every(h)} hours`;
  }
  if (/^\d+$/.test(m) && /^\d+$/.test(h) && mo === "*") {
    const at = `${clock(Number(h), Number(m))} UTC`;
    if (d === "*" && w === "*") return `Every day at ${at}`;
    if (d === "*" && /^[0-7]$/.test(w)) return `Every ${DAYS[Number(w)]} at ${at}`;
    if (/^\d+$/.test(d) && w === "*") return `Day ${d} of each month`;
  }
  return cron;
};
