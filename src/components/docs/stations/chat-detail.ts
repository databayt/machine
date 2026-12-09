// docs/stations/chat-detail — what the dialog of each card of the Chat flow (chat-chart.ts) tells: why it is done this way, what happens when it
// fails, and where to read more. Keyed by the card's English text (unique in the chart; pure.test.ts checks that every card has an entry and no
// entry is left over). Write what is true in the code today. A card's own line (its `note`) is shown too, so do not repeat it.
import { CHAT_DETAIL_HOME } from "./chat-detail-home.ts"
import { CHAT_DETAIL_INPUT } from "./chat-detail-input.ts"
import { CHAT_DETAIL_RUN } from "./chat-detail-run.ts"
import type { StepDetail } from "./chat-detail-types.ts"
import { CHAT_DETAIL_UNDERSTAND } from "./chat-detail-understand.ts"

export type { StepDetail } from "./chat-detail-types.ts"

export const CHAT_DETAIL: Record<string, StepDetail> = {
  ...CHAT_DETAIL_HOME,
  ...CHAT_DETAIL_INPUT,
  ...CHAT_DETAIL_UNDERSTAND,
  ...CHAT_DETAIL_RUN,
}
