// intent — the shapes of the two commands of the Rust reader (`plugin:intent|read` and `plugin:intent|options`).
// They mirror intent/rust.rs and slots.rs; the gate and the task are the shapes in gate/types.ts.
import type { Gate, TaskSpec } from "../gate/types.ts"

/** A value the person picked for a slot. It counts while its words are still in the text. */
export interface IntentPick {
  slot: string
  value: string
}

/** What both commands are asked. Lists are never null (Rust refuses a null for a field that is not optional). */
export interface IntentRequest {
  text: string
  /** `typed` or `voice`. */
  source: string
  selectedDept: string
  repo: string | null
  hidden: string[]
  /** "from→to" dictionary fixes the person undid. */
  rejected: string[]
  /** Titles of attachments held outside the text. */
  attachments: string[]
  picks: IntentPick[]
  /** Slots the person passed over: not asked again, and not counted as filled. */
  skipped: string[]
  refined: string | null
  /** `front` when the front layer rewrote the text; anything else is the refine. */
  rewrittenBy: "refine" | "front" | null
  id: string
}

/** What to ask next. `kind` says where the options of the slot come from; `text` has none. */
export interface IntentNext {
  id: string
  label: { en: string; ar: string }
  required: boolean
  kind: "place" | "page" | "school" | "choice" | "list" | "text"
}

export interface IntentReading {
  gate: Gate
  task: TaskSpec
  next: IntentNext | null
  /** Ids of the slots that are filled. */
  filled: string[]
  /** No required slot is open. */
  ready: boolean
}

/** One option to pick: `insert` goes after the text, once `replace` UTF-16 units are cut off its end. */
export interface IntentOption {
  value: string
  label: string
  insert: string
  replace: number
}

export interface IntentOptionsRequest extends IntentRequest {
  slot: string
}

/** What the home box makes of a draft: the detail it asks next, its grey words (required details only) and its options. */
export interface IntentHint {
  slot: string
  kind: IntentNext["kind"]
  required: boolean
  /** The grey text after the caret, in the language of the typed text. Null for an optional detail: its options show alone. */
  label: string | null
  options: IntentOption[]
  /** Asks for the options once more: the first answer after a cold start can be empty while the source warms. */
  retry?: () => Promise<IntentOption[]>
}

/** What the box shows under itself while it asks for a detail: the rows, the highlighted one and the list's id. */
export interface IntentView {
  slot: string
  options: IntentOption[]
  highlighted: number | null
  listId: string
}

/** What the rows under the box can ask of the box. */
export interface IntentControl {
  /** Picks the option at this index of the rows. */
  pick: (index: number) => void
  /** Passes over the detail being asked. */
  skip: () => void
}

/** What the chat asks for the missing details of a request composed from taps (`plugin:intent|questions`; camelCase of Rust). */
export interface IntentQuestionsRequest {
  department: string
  formula: string
  repo: string | null
  /** Slot to value, as the person chose. */
  set: Record<string, string>
  /** The slots the station could not fill. */
  missing: string[]
  /** The slots the person touched: never asked again. */
  touched: string[]
  lang: "en" | "ar"
}

/** One choice of a question: `value` is what `station fill --set slot=value` takes (a formula's stored choice, English); `label` is in the asked language. */
export interface IntentChoice {
  value: string
  label: string
}

export interface IntentQuestion {
  slot: string
  label: { en: string; ar: string }
  kind: IntentNext["kind"]
  required: boolean
  /** Empty for free text, and while the source of a list is still warming. */
  options: IntentChoice[]
  /** The value now in effect for an optional detail; one of `options`, or null. */
  default: string | null
}

export interface IntentQuestions {
  /** The formula is known and no required detail is open. */
  ready: boolean
  questions: IntentQuestion[]
}
