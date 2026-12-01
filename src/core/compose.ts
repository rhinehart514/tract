// Gmail opens a compose window with everything filled in. You press send there,
// so the only way out stays your own inbox. Pure: the web app uses it too.
export const gmailComposeUrl = (to: string, subject: string, body: string): string => {
  const q = new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body });
  return `https://mail.google.com/mail/?${q.toString()}`;
};
