// docs/stations/compute — where the company gets computing power to run open-weight models: what it is, what to buy, what to build,
// what to rent, and how to spread the work over the team's laptops. A decision aid: each page ends with our advice and what is still open.
import type { Page } from "../../config.ts"
import { BUILD } from "./build.ts"
import { BUY } from "./buy.ts"
import { CLOUD } from "./cloud.ts"
import { COMPARE } from "./compare.ts"
import { DECISIONS } from "./decisions.ts"
import { HUB } from "./hub.ts"
import { LAPTOPS } from "./laptops.ts"
import { POWER } from "./power.ts"
import { SAFE } from "./safe.ts"

export const COMPUTE_PAGES: Page[] = [HUB, POWER, BUY, BUILD, CLOUD, LAPTOPS, COMPARE, SAFE, DECISIONS]
