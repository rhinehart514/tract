// Approval is bound to the exact move you approved: channel, recipient, subject,
// title and body. Any edit after approving changes the hash and the approval is gone.

import { createHash } from "node:crypto";

export { gmailComposeUrl } from "./compose.ts";

export const approvalHash = (m: { channel: string; to: string; subject: string; title: string; body: string }): string =>
  createHash("sha256")
    .update([m.channel, m.to.trim().toLowerCase(), m.subject, m.title, m.body].join("\u0000"))
    .digest("hex")
    .slice(0, 16);

// At most this many one-to-one messages per person per week, across all products.
export const WEEKLY_CAP = 1;
