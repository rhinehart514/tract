// One component per frame (FRAME_SPECS in core/distribution.ts): copy drawn in the place it's read.
import type { ComponentType } from "react";
import type { FrameId } from "@core/distribution.ts";
import { EmailInbox, EmailOpen } from "./Email";
import { HeroDesktop, HeroMobile } from "./Hero";
import type { FrameProps } from "./parts";
import { BlueskyPost, XPost } from "./Post";
import { LinkCard, Listing, SearchResult } from "./Web";

export const FRAME_VIEW: Record<FrameId, ComponentType<FrameProps>> = {
  "hero-desktop": HeroDesktop,
  "hero-mobile": HeroMobile,
  "email-inbox": EmailInbox,
  "email-open": EmailOpen,
  "x-post": XPost,
  "bluesky-post": BlueskyPost,
  listing: Listing,
  "search-result": SearchResult,
  "link-card": LinkCard,
  // Placeholders until the frames track draws them: the product's first screen reads like its hero,
  // an assistant's answer like a result about it.
  onboarding: HeroDesktop,
  "ai-answer": SearchResult,
};
export type { FrameProps } from "./parts";
