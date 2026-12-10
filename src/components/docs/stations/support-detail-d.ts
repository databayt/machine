// docs/stations/support-detail-d — the one builder of a dialog in the Support line: why, when it fails, and where to read more.
import type { Text } from "../config.ts"
import { T } from "./helpers.ts"
import type { StepDetail } from "./chat-detail-types.ts"

type Pair = [string, string]

/** A dialog: `why` and `fails` as [en, ar]; `refs` as extra code, issues and a page; `does` (en, ar) for a question. */
export const d = (why: Pair, fails: Pair, refs?: StepDetail["refs"], does?: Pair): StepDetail => ({
  ...(does ? { does: T(...does) } : {}),
  why: T(...why),
  fails: T(...fails),
  ...(refs ? { refs } : {}),
})

export type { StepDetail, Text }
