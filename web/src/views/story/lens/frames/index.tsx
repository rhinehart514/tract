// One component per frame (FRAME_SPECS in core/distribution.ts): copy drawn in the place it's read.
import type { ComponentType } from "react";
import type { FrameId } from "@core/distribution.ts";
import { AiAnswer } from "./AiAnswer";
import { EmailInbox, EmailOpen } from "./Email";
import { HeroDesktop, HeroMobile } from "./Hero";
import { Onboarding } from "./Onboarding";
import type { FrameProps } from "./parts";
import { BlueskyPost, XPost } from "./Post";
import { LinkedInPost, RedditPost, VideoScript } from "./Social";
import { LinkCard, Listing, SearchResult } from "./Web";

export const FRAME_VIEW: Record<FrameId, ComponentType<FrameProps>> = {
  "hero-desktop": HeroDesktop,
  "hero-mobile": HeroMobile,
  "email-inbox": EmailInbox,
  "email-open": EmailOpen,
  "x-post": XPost,
  "bluesky-post": BlueskyPost,
  "linkedin-post": LinkedInPost,
  "reddit-post": RedditPost,
  "video-script": VideoScript,
  listing: Listing,
  "search-result": SearchResult,
  "link-card": LinkCard,
  onboarding: Onboarding,
  "ai-answer": AiAnswer,
};
export type { FrameProps } from "./parts";
