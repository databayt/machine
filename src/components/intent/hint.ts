// intent — what the home box makes of a first message as it is typed: the detail still missing, its grey words and its options.
// Asks Rust through two functions it is given (`read`, `options`), so it runs the same under a test. No React, no IPC of its own.
import { cleanOptions, hintLabel, requestOf, shouldSkipFree, worthReading } from "./pure.ts"
import type { IntentHint, IntentOption, IntentOptionsRequest, IntentPick, IntentReading, IntentRequest } from "./types.ts"

/** What the home box remembers while one first message is written. */
export interface HintState {
  picks: IntentPick[]
  /** Details the person passed over (Esc, ✕, or answered in their own words). */
  skipped: string[]
  /** The free-text detail whose grey words were shown, and the text then: three more words and it is passed over. */
  free: { slot: string; text: string } | null
}

export const EMPTY_HINT_STATE: HintState = { picks: [], skipped: [], free: null }

/** What a draft is read with. */
export interface HintEnv {
  selectedDept: string
  repo: string | null
  hidden: readonly string[]
  /** "from→to" dictionary fixes the person undid. */
  rejected: readonly string[]
  /** The category file's fallback id: a text that reads as that and matches no formula is too loose for a hint. */
  fallback: string | null
}

export interface HintIO {
  read: (request: IntentRequest) => Promise<IntentReading>
  options: (request: IntentOptionsRequest) => Promise<IntentOption[]>
}

/**
 * The hint for a draft, and the state after it. Null when a hint would be noise: the draft is not worth reading, Rust refused,
 * nothing is missing, there is no formula and no real category, or the missing detail is optional free text (nothing to show).
 * It never throws.
 */
export async function readHint(text: string, env: HintEnv, state: HintState, io: HintIO): Promise<{ hint: IntentHint | null; state: HintState }> {
  const w = worthReading(text)
  if (!w) return { hint: null, state: { ...state, free: null } }
  const ask = (skipped: readonly string[]): IntentRequest =>
    requestOf({
      text: w.body,
      source: "typed",
      selectedDept: env.selectedDept,
      repo: env.repo,
      hidden: [...env.hidden],
      rejected: [...env.rejected],
      attachments: w.attachments,
      picks: state.picks,
      skipped: [...skipped],
      id: "hint",
    })
  try {
    let skipped = state.skipped
    let free = state.free
    let r = await io.read(ask(skipped))
    // A free-text detail has no words to test, so it would stay asked for ever: three more words typed on, and it is passed over.
    if (r.next?.kind === "text" && free && free.slot === r.next.id && shouldSkipFree(free.text, w.body)) {
      skipped = [...skipped, r.next.id]
      free = null
      r = await io.read(ask(skipped))
    }
    const real = !!r.gate.formula || (!!r.task.category && r.task.category.id !== env.fallback)
    const next = r.next
    if (!real || !next || (next.kind === "text" && !next.required)) return { hint: null, state: { ...state, skipped, free: null } }
    if (next.kind === "text") free = free && free.slot === next.id ? free : { slot: next.id, text: w.body }
    else free = null
    const request: IntentOptionsRequest = { ...ask(skipped), slot: next.id }
    const ask1 = () => io.options(request)
    const options = next.kind === "text" ? [] : cleanOptions(await ask1())
    return {
      hint: {
        slot: next.id,
        kind: next.kind,
        required: next.required,
        // The grey words stay for a required detail, as before; an optional one shows its options alone.
        label: next.required ? hintLabel(w.body, next.label) : null,
        options,
        ...(next.kind === "text" ? {} : { retry: ask1 }),
      },
      state: { ...state, skipped, free },
    }
  } catch {
    return { hint: null, state }
  }
}
