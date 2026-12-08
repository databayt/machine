// intent — the pure parts of the hint and the options in the home box: whether a draft is worth reading, the label in the language
// of the typed text, and the small rules of picking (apply an option, which picks still stand, when a free-text slot is passed over).
// Reading the text is Rust's (intent/rust.rs through intent/actions.ts). Pure: no React, no IPC, no clock (node --test src/components/intent/pure.test.ts).
import { rowTitle, splitReferences } from "../chat/attach.ts"
import { normWord, tokenize } from "../chat/keywords.ts"
import type { Answered, AskQuestion } from "../chat/ask-pure.ts"
import { MAX_OPTIONS } from "../chat/options.ts"
import { alreadyFormula } from "../gate/pure.ts"
import type { IntentOption, IntentPick, IntentQuestion, IntentRequest } from "./types.ts"

/** A longer text is a brief already, not a first line: no hint (the composer stops its own ghost at the same length). */
export const MAX_CHARS = 400

/** Words typed after a free-text slot's hint was shown before the slot is passed over. */
export const SKIP_AFTER_WORDS = 3

const ARABIC = /[؀-ۿ]/

export const hasArabic = (text: string): boolean => ARABIC.test(text)

/** The label in the language of the typed text (Arabic letters give Arabic), whatever the screen's language is. */
export const hintLabel = (text: string, label: { en: string; ar: string }): string => (hasArabic(text) ? label.ar : label.en)

/** What Rust reads of a draft: the words without the references block, and the titles of the rows in the block. */
export interface Worth {
  body: string
  attachments: string[]
}

/**
 * The draft as it is worth reading, or null when a hint would be noise: too short, a command, a filled formula, too long.
 * The references block is material, not words: `prepare` splits it off the same way before it reads.
 */
export function worthReading(text: string): Worth | null {
  if (alreadyFormula(text)) return null
  const split = splitReferences(text)
  const body = split?.body ?? text
  const trimmed = body.trim()
  if (!trimmed || trimmed.startsWith("/") || trimmed.length > MAX_CHARS) return null
  // Arabic joins articles and prepositions to the next word ("أضف زر" is a whole request), so two words are enough there.
  const words = trimmed.split(/\s+/).length
  if (words < (hasArabic(trimmed) ? 2 : 3)) return null
  return { body, attachments: split ? split.rows.map(rowTitle) : [] }
}

/**
 * The text after a pick: `replace` UTF-16 units off its end (the half-typed word the option completes), one space when what is
 * left does not end in whitespace, then `insert`.
 */
export function applyOption(text: string, opt: Pick<IntentOption, "insert" | "replace">): string {
  const cut = Math.min(Math.max(0, Math.floor(opt.replace) || 0), text.length)
  const kept = text.slice(0, text.length - cut)
  return `${kept}${kept && !/\s$/.test(kept) ? " " : ""}${opt.insert}`
}

/** The picks with this one added: one pick per slot, a new pick for a slot replaces the old one. */
export const withPick = (picks: readonly IntentPick[], pick: IntentPick): IntentPick[] => [...picks.filter((p) => p.slot !== pick.slot), pick]

/** The prefix-less form of an Arabic word (و ب ل ف ك), as the reader folds it. */
const bareOf = (norm: string): string => (norm.length >= 5 && /^[وبلفك]/.test(norm) ? normWord(norm.slice(1)) : norm)

/** Whether the folded words of `value` appear one after another in the text, with or without an Arabic one-letter prefix. */
function said(text: string, value: string): boolean {
  const w = tokenize(value).map((t) => t.norm)
  if (!w.length) return false
  const toks = tokenize(text).map((t) => t.norm)
  const bares = toks.map(bareOf)
  for (let i = 0; i + w.length <= toks.length; i++) if (w.every((x, k) => toks[i + k] === x || bares[i + k] === x)) return true
  return false
}

/** The picks whose words are still in the text (in any of `texts`: the typed one and the corrected one). Change or delete them and the slot is open again. */
export const livePicks = (picks: readonly IntentPick[], texts: string | readonly string[]): IntentPick[] => {
  const all = typeof texts === "string" ? [texts] : texts
  return picks.filter((p) => all.some((t) => said(t, p.value)))
}

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length

/**
 * A free-text slot has no options, only its grey hint. Once the hint was shown for `shownFor` and the person has typed
 * SKIP_AFTER_WORDS more words on, they are answering it in their own words: the slot is passed over.
 */
export const shouldSkipFree = (shownFor: string, now: string): boolean => wordCount(now) - wordCount(shownFor) >= SKIP_AFTER_WORDS

/**
 * ArrowDown and ArrowUp over the rows of the options. ArrowDown with nothing highlighted enters the first row (the caller checks
 * that the caret is at the end of the text); it stops at the last row. ArrowUp from the first row leaves the options (null).
 * `undefined`: not ours, the textarea moves its caret as it always did.
 */
export function moveHighlight(highlighted: number | null, rows: number, key: "ArrowDown" | "ArrowUp"): number | null | undefined {
  if (rows <= 0) return undefined
  const at = highlighted !== null && highlighted >= 0 && highlighted < rows ? highlighted : null
  if (key === "ArrowDown") return at === null ? 0 : Math.min(at + 1, rows - 1)
  if (at === null) return undefined
  return at === 0 ? null : at - 1
}

/** The options as shown: a value once, nothing without a label or words to insert, at most three, in the order Rust ranked them. */
export function cleanOptions(options: readonly IntentOption[]): IntentOption[] {
  const seen = new Set<string>()
  const out: IntentOption[] = []
  for (const o of options) {
    if (!o || typeof o.value !== "string" || typeof o.label !== "string" || typeof o.insert !== "string") continue
    if (!o.label.trim() || !o.insert.trim() || seen.has(o.value)) continue
    seen.add(o.value)
    out.push({ value: o.value, label: o.label, insert: o.insert, replace: Number.isFinite(o.replace) ? o.replace : 0 })
    if (out.length === MAX_OPTIONS) break
  }
  return out
}

/** A request with every field present and no null where Rust wants a list or a string. */
export function requestOf(r: Partial<IntentRequest> & { text: string }): IntentRequest {
  return {
    text: r.text,
    source: r.source === "voice" ? "voice" : "typed",
    selectedDept: r.selectedDept ?? "",
    repo: r.repo ?? null,
    hidden: r.hidden ?? [],
    rejected: r.rejected ?? [],
    attachments: r.attachments ?? [],
    picks: r.picks ?? [],
    skipped: r.skipped ?? [],
    refined: r.refined ?? null,
    rewrittenBy: r.rewrittenBy ?? null,
    id: r.id ?? "",
  }
}

// ---- the questions of the chat ----------------------------------------------------------------------------

const HEADER_MAX = 12
const ASKING = /^(which|what|who|whom|whose|how|when|where|why|أي|كم|من|لمن|ما|ماذا|متى|أين|كيف)(\s|$)/i

/** The label as a question in plain words: a label that already asks is kept, any other is asked for ("Please give …"). */
function askText(label: string, lang: "en" | "ar"): string {
  const t = label.trim().replace(/[?؟]+$/, "").trim()
  if (!t) return lang === "ar" ? "؟" : "?"
  const asks = ASKING.test(t) || /[?؟]\s*$/.test(label)
  const head = lang === "ar" ? (asks ? t : `أدخل ${t}`) : asks ? t.charAt(0).toUpperCase() + t.slice(1) : `Please give ${t}`
  return lang === "ar" ? `${head}؟` : asks ? `${head}?` : `${head}.`
}

/**
 * The questions of the Rust command as the chat's `AskQuestion`s: the key is the slot, each option carries the value the
 * station takes, the header is the label cut to 12 characters (by code point). A question with no options is free text.
 */
export function toAsk(questions: readonly IntentQuestion[], lang: "en" | "ar"): AskQuestion[] {
  return questions.map((q) => {
    const label = (lang === "ar" ? q.label.ar : q.label.en).trim() || q.slot
    const header = [...label.replace(/[?؟]+$/, "").trim()].slice(0, HEADER_MAX).join("").trim() || q.slot.slice(0, HEADER_MAX)
    return {
      key: q.slot,
      question: askText(label, lang),
      header,
      multiSelect: false,
      options: q.options.map((o) => ({ label: o.label, description: "", value: o.value })),
    }
  })
}

/** The slot-to-value map of what the wizard collected for these questions: the picked value, else the typed text; empty ones are dropped. */
export function setFrom(questions: readonly IntentQuestion[], answered: readonly Answered[]): Record<string, string> {
  const known = new Set(questions.map((q) => q.slot))
  const set: Record<string, string> = {}
  for (const a of answered) {
    if (!a.key || !known.has(a.key)) continue
    const v = (a.value ?? a.answer ?? "").trim()
    if (v) set[a.key] = v
  }
  return set
}
