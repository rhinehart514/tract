// Approval is bound to the exact text: channel, recipient, subject, title, body.
// Any edit after approving changes the hash, and the approval no longer counts.

import { createHash } from "node:crypto";
import type { FrameText } from "../core/channels.ts";
import type { ChannelId } from "../core/types.ts";

export const approvalHashOf = (channel: ChannelId, t: FrameText): string =>
  createHash("sha256")
    .update([channel, t.to.trim().toLowerCase(), t.subject, t.title, t.body].join("\u0000"))
    .digest("hex")
    .slice(0, 16);
