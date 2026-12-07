// intent — the hint in the home box: what the gate has understood of a first message so far, and the next piece it still lacks.
// Pure: no React, no IPC, no clock (node --test src/components/intent/pure.test.ts). Not a second engine: it runs the gate's own
// steps (runGate → buildTask → workIntent), so the hint says what the gate does on Send.
import { rowTitle, splitReferences } from "../chat/attach.ts"
import { workIntent } from "../gabriel/intent-pure.ts"
import type { Actor, WorkIntent } from "../gabriel/intelligence.ts"
import { alreadyFormula, runGate } from "../gate/pure.ts"
import { buildTask } from "../gate/task.ts"
import type { CategoryFile, GatePack, GateSource, Vocab } from "../gate/types.ts"
import type { SkillItem } from "../chat/keywords.ts"

/** A longer text is a brief already, not a first line: no hint (the composer stops its own ghost at the same length). */
export const MAX_CHARS = 400

/** What the gate reads at send time (the same inputs `prepare` loads). */
export interface PredictInput {
  packs: GatePack[]
  categories: CategoryFile
  /** The vocabulary the gate would use, without the fixes the person undid. */
  vocab: Vocab
  catalog: SkillItem[]
  hidden?: readonly string[]
  selectedDept: string
  /** The repo selected in the chat. It fills `where`, as it does on Send. */
  repo: string | null
  /** Titles of attachments held outside the text (the references block in the text counts too). */
  attachments?: string[]
  source?: GateSource
  actor?: Actor
}

export interface Prediction {
  intent: WorkIntent
  /** Ids of the category's `requires` that the text, the repo or an attachment already satisfies. */
  filled: string[]
  /** The first piece still missing, or null when the request is complete. */
  missing: { id: string; label: { en: string; ar: string } } | null
}

const ARABIC = /[؀-ۿ]/

export const hasArabic = (text: string): boolean => ARABIC.test(text)

/** The label in the language of the typed text (Arabic letters give Arabic), whatever the screen's language is. */
export const hintLabel = (text: string, label: { en: string; ar: string }): string => (hasArabic(text) ? label.ar : label.en)

const DEFAULT_ACTOR: Actor = { id: "", role: "", kind: "user" }

/** The gate's reading of a draft, or null when a hint would be noise (too short, a command, a formula, too long, no real category). */
export function predict(text: string, i: PredictInput): Prediction | null {
  if (alreadyFormula(text)) return null
  // The references block is material, not words: `prepare` splits it off the same way before it scores.
  const split = splitReferences(text)
  const body = split?.body ?? text
  const trimmed = body.trim()
  if (!trimmed || trimmed.startsWith("/") || trimmed.length > MAX_CHARS) return null
  // Arabic joins articles and prepositions to the next word ("أضف زر" is a whole request), so two words are enough there.
  const words = trimmed.split(/\s+/).length
  if (words < (hasArabic(trimmed) ? 2 : 3)) return null
  const attachments = [...(i.attachments ?? []), ...(split ? split.rows.map(rowTitle) : [])]
  const gate = runGate({ raw: body, source: i.source ?? "typed", selectedDept: i.selectedDept, packs: i.packs, vocab: i.vocab, catalog: i.catalog, hidden: i.hidden, repo: i.repo })
  const task = buildTask(gate, { id: "hint", refined: null, categories: i.categories, selectedDept: i.selectedDept, attachments: attachments.length ? attachments : undefined })
  if (!task.category || task.category.id === i.categories.fallback) return null
  const cat = i.categories.categories.find((c) => c.id === task.category!.id)
  if (!cat) return null
  const lacking = new Set(task.missing.map((m) => m.id))
  const filled = cat.requires.filter((r) => !lacking.has(r.id)).map((r) => r.id)
  // `missingInfo` gives labels only: the first missing id maps back to its requirement for both languages.
  const first = cat.requires.find((r) => r.id === task.missing[0]?.id)
  return {
    intent: workIntent(task, i.actor ?? { ...DEFAULT_ACTOR, role: i.selectedDept }, { status: "draft" }),
    filled,
    missing: first ? { id: first.id, label: { en: first.label.en, ar: first.label.ar ?? first.label.en } } : null,
  }
}
