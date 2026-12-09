// docs/stations/chat-detail-types — the shape of one card's dialog in the Chat flow (see chat-detail.ts).
import type { Text } from "../config.ts"

export interface StepDetail {
  /** What a question (a diamond) decides. Cards have a `note` for this. */
  does?: Text
  /** Why it is done this way. */
  why: Text
  /** What happens when it fails or cannot run. */
  fails: Text
  /** More to read. The card's own `code` is always listed first; `code` here adds more ("<path under src/components> <name>"). */
  refs?: {
    code?: string[]
    /** Issues like "machine#90", or decisions like "D-20261207-chat-front-layer-haiku". */
    issues?: string[]
    /** The id of a docs page that tells more. */
    page?: string
  }
}
