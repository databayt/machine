// docs/stations/token-pool — the free token pool (OmniRoute on this computer): what it gives, how the home chat reaches it,
// what it served, and what to fix (databayt/machine#255). kun owns the pool itself: kun/content/docs/machine/pool.mdx.
import type { Page } from "../../config.ts"
import { CHAT } from "./chat.ts"
import { GAPS } from "./gaps.ts"
import { HUB } from "./hub.ts"
import { USAGE } from "./usage.ts"

export const TOKEN_POOL_PAGES: Page[] = [HUB, CHAT, USAGE, GAPS]
