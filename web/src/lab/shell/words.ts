// The person's own words as a title: its first letter capital, the rest as written.
export const sentence = (words: string): string => {
  const t = words.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
};
