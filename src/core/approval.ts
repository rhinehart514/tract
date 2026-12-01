// Approval is bound to the exact text you approved. Any edit after approving
// changes the hash, and the approval no longer counts.

import { createHash } from "node:crypto";

export { gmailComposeUrl } from "./compose.ts";

export const approvalHash = (to: string, subject: string, body: string): string =>
  createHash("sha256").update(`${to.trim().toLowerCase()}\u0000${subject}\u0000${body}`).digest("hex").slice(0, 16);

export const WEEKLY_CAP = 1;
