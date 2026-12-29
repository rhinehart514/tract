// Communities a first touch goes into (src/core/firsttouch.ts): each one's self-promotion rule as it was
// read and quoted, and when a person resumed one a removal, flag or "is this a bot?" paused. Reading a
// rule and writing it down sends nothing and approves nothing; only a person resumes a community.

import { communityOf, type Community } from "../core/firsttouch.ts";
import type { CommunityRule } from "../core/distribution.ts";
import { GtmError } from "../shared/errors.ts";
import { str, type Row, type Sql } from "../shared/sql.ts";

export interface RuleInput {
  // A link into the community (a post, its rules page) or its id ("reddit.com/r/selfhosted").
  community: string;
  quote: string;
  source: string;
  // The day it was read, YYYY-MM-DD.
  readOn: string;
  by: string;
}

export interface Communities {
  // Every rule recorded on this machine, newest first.
  rules(): Promise<CommunityRule[]>;
  recordRule(r: RuleInput): Promise<CommunityRule>;
  resumes(product: string): Promise<{ community: string; at: string; by: string }[]>;
  // A person's action only: never over MCP.
  resume(product: string, community: string, by: string): Promise<void>;
}

const toRule = (r: Row): CommunityRule => ({ community: str(r.community), label: str(r.label), quote: str(r.quote), source: str(r.source), checkedAt: str(r.read_on) });

// What a community is called by its id or any link into it: a rules page, a post, the place itself.
export const resolveCommunity = (said: string): Community | null => {
  const s = said.trim();
  const linked = communityOf(/^https?:\/\//i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`);
  if (linked) return linked;
  const sub = /^\/?r\/([A-Za-z0-9_]+)$/.exec(s)?.[1];
  if (sub) return communityOf(`https://www.reddit.com/r/${sub}`);
  // The ids communityOf gives back: a Discord server's, and a forum's bare host.
  const guild = /^discord(?:app)?\.com\/(\d+)$/.exec(s)?.[1];
  if (guild) return communityOf(`https://discord.com/channels/${guild}`);
  const host = /^(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/?$/i.exec(s)?.[1]?.toLowerCase().replace(/^www\./, "");
  return host && !communityOf(`https://${host}/x/y`) && !/(^|\.)(reddit|github|discord|x|twitter|bsky|linkedin)\./.test(`${host}.`) ? { id: host, label: host, kind: "forum" } : null;
};

export const createCommunities = (db: Sql): Communities => ({
  async rules() {
    return (await db.all("select * from community_rules order by id desc")).map(toRule);
  },
  async recordRule(r) {
    const at = resolveCommunity(r.community);
    if (!at) throw new GtmError(`“${r.community}” isn't a community Cofork knows: give a link into it (a subreddit, a GitHub repo, a Discord server, a forum).`, 400, "unknown_community");
    const quote = r.quote.trim();
    if (quote.length < 10 || quote.length > 2000) throw new GtmError("Quote the rule word for word, as the community wrote it (10 to 2,000 characters).", 400, "bad_quote");
    if (!/^https?:\/\/\S+$/.test(r.source.trim())) throw new GtmError("Give the link where the rule is written.", 400, "bad_source");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.readOn) || Date.parse(r.readOn) > Date.now() + 86_400_000) throw new GtmError("Say the day it was read, like 2026-12-08.", 400, "bad_date");
    const made = await db.one("insert into community_rules (community, label, quote, source, read_on, read_by) values (?, ?, ?, ?, ?, ?) returning *", at.id, at.label, quote, r.source.trim(), r.readOn, r.by);
    return toRule(made as Row);
  },
  async resumes(product) {
    return (await db.all("select community, at, by from community_resumes where product = ? order by id", product)).map((r) => ({ community: str(r.community), at: str(r.at), by: str(r.by) }));
  },
  async resume(product, community, by) {
    await db.run("insert into community_resumes (product, community, by) values (?, ?, ?)", product, community, by);
  },
});
