// The source plug-ins gtm knows. Add yours here.

import type { SourceInfo } from "../../core/types.ts";
import { github } from "./github.ts";
import { hn } from "./hn.ts";
import { mcpRegistry } from "./mcpRegistry.ts";
import type { Source } from "./types.ts";

export const SOURCES: Record<string, Source> = { [hn.type]: hn, [github.type]: github, [mcpRegistry.type]: mcpRegistry };

export const sourceInfo = (): SourceInfo[] => Object.values(SOURCES).map(({ type, label, produces }) => ({ type, label, produces }));
