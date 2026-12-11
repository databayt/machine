// chat — ArrowUp in an empty box recalls this chat's earlier prompts (ArrowDown goes forward). A recalled prompt that is edited
// is a normal draft again. Pure (node --test src/components/chat/recall.test.ts).
import { splitReferences } from "./attach.ts"
import { stripCite } from "./cite-pure.ts"

/** The few fields of a turn the recall reads (`Message` has more). */
export interface TurnLike {
  role: "user" | "assistant"
  text: string
  /** A line the app wrote itself (a refusal, a command's answer): never recalled. */
  local?: boolean
}

/** What the person typed in each turn, oldest first: the words only (no References block, no quote), the same prompt once in a row. */
export function userPrompts(turns: readonly TurnLike[]): string[] {
  const out: string[] = []
  for (const m of turns) {
    if (m.role !== "user" || m.local) continue
    const words = stripCite(splitReferences(m.text)?.body ?? m.text).trim()
    if (words && out[out.length - 1] !== words) out.push(words)
  }
  return out
}

/** Where the recall is: the prompt now shown (`at` an index into the prompts), or none. */
export interface Recall {
  at: number | null
  /** The exact text it wrote: while the box holds it the arrows go on; once it differs, the person edited it. */
  shown: string | null
}

export const IDLE: Recall = { at: null, shown: null }

export type RecallKey = "ArrowUp" | "ArrowDown"

/**
 * One arrow. `onEdge` is whether the caret is on the first line (ArrowUp) or the last (ArrowDown) of the box, so a recalled
 * prompt of several lines is still walked with the arrows. Null: this key is not for the recall (the box keeps it).
 * - An empty box: ArrowUp shows the newest prompt.
 * - A recalled prompt, untouched: ArrowUp goes back, ArrowDown forward, and past the newest the box is empty again.
 * - Anything else (a draft, or an edited recall): not ours.
 */
export function recallStep(state: Recall, key: RecallKey, text: string, prompts: readonly string[], onEdge: boolean): { state: Recall; text: string } | null {
  if (!prompts.length) return null
  const recalling = state.at !== null && state.shown !== null && text === state.shown
  if (!recalling) {
    if (text !== "" || key !== "ArrowUp") return null
    const at = prompts.length - 1
    return { state: { at, shown: prompts[at]! }, text: prompts[at]! }
  }
  if (!onEdge) return null
  if (key === "ArrowUp") {
    const at = Math.max(0, state.at! - 1)
    return { state: { at, shown: prompts[at]! }, text: prompts[at]! }
  }
  const at = state.at! + 1
  if (at >= prompts.length) return { state: IDLE, text: "" }
  return { state: { at, shown: prompts[at]! }, text: prompts[at]! }
}

/** Whether the caret is on the first (up) or last (down) line of `text`. */
export const onEdgeLine = (text: string, caret: number, key: RecallKey): boolean =>
  key === "ArrowUp" ? !text.slice(0, caret).includes("\n") : !text.slice(caret).includes("\n")
