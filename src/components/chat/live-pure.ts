// chat — the composer's live helpers: autocorrect on a word boundary and its one-key undo, the spans the box draws
// (detected terms, the flash of a fix) and the dictated text's deterministic polish. Pure: no React, no IPC
// (node --test src/components/chat/live-pure.test.ts).
import { correct } from "../gate/pure.ts"
import { fixLast, fixWord, wordDiff, type DetectSources, type KnownTerms, type LastFix } from "../gate/spell.ts"
import { normWord } from "./keywords.ts"
import type { Vocab } from "../gate/types.ts"

const LETTER = /[\p{L}\p{M}\p{N}]/u

/** True when `next` is `prev` plus exactly one non-letter character typed at `caret - 1`: a word boundary. */
export function insertedBoundary(prev: string, next: string, caret: number): boolean {
  if (next.length !== prev.length + 1 || caret < 1 || caret > next.length) return false
  if (next.slice(0, caret - 1) + next.slice(caret) !== prev) return false
  return !LETTER.test(next[caret - 1]!)
}

/** A fix the box applied and may still take back: the word, the text it left and the caret it left. */
export interface AppliedFix {
  from: string
  to: string
  start: number
  end: number
  /** The text right after the fix. */
  text: string
  /** The caret right after the fix. */
  caret: number
}

/** The fix for the word just finished when the last edit typed a boundary; null otherwise. */
export function liveFix(prev: string, next: string, caret: number, vocab: Vocab, known: KnownTerms, rejected: ReadonlySet<string>): (LastFix & { applied: AppliedFix }) | null {
  if (!insertedBoundary(prev, next, caret)) return null
  const r = fixLast(next, caret, vocab, known, rejected)
  if (!r) return null
  return { ...r, applied: { from: r.fix.from, to: r.fix.to, start: r.fix.start, end: r.fix.end, text: r.text, caret: r.caret } }
}

/**
 * Backspace right after a fix: the original word comes back (the delimiter stays) instead of a character going. Only while
 * the text and the caret are exactly where the fix left them.
 */
export function undoFix(text: string, caret: number, a: AppliedFix | null): { text: string; caret: number; from: string; to: string } | null {
  if (!a || text !== a.text || caret !== a.caret || text.slice(a.start, a.end) !== a.to) return null
  return { text: text.slice(0, a.start) + a.from + text.slice(a.end), caret: caret + (a.from.length - a.to.length), from: a.from, to: a.to }
}

/** The key the rejected set uses for a pair. */
export const pairKey = (from: string, to: string): string => `${from}→${to}`

/** Spans of both lists, sorted, with any that overlap joined. */
export function mergeSpans(a: readonly [number, number][], b: readonly [number, number][]): [number, number][] {
  const all = [...a, ...b].filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0] || x[1] - y[1])
  const out: [number, number][] = []
  for (const [s, e] of all) {
    const last = out[out.length - 1]
    if (last && s < last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

export interface Segment {
  text: string
  /** Under a skill, route or detected term. */
  line: boolean
  /** The word just fixed. */
  flash: boolean
}

/** The text cut at every span edge, each piece saying whether it is underlined and/or flashing. */
export function segments(text: string, spans: readonly [number, number][], flash: readonly [number, number] | null): Segment[] {
  const cuts = new Set<number>([0, text.length])
  const clamp = (n: number) => Math.max(0, Math.min(text.length, n))
  for (const [s, e] of spans) { cuts.add(clamp(s)); cuts.add(clamp(e)) }
  if (flash) { cuts.add(clamp(flash[0])); cuts.add(clamp(flash[1])) }
  const pts = [...cuts].sort((x, y) => x - y)
  const inside = (a: number, b: number, [s, e]: readonly [number, number]) => a >= s && b <= e
  const out: Segment[] = []
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!
    const b = pts[i + 1]!
    if (b <= a) continue
    out.push({ text: text.slice(a, b), line: spans.some((sp) => inside(a, b, sp)), flash: !!flash && inside(a, b, flash) })
  }
  return out
}

/** The last word (letters, marks, digits) ending at the end of `line`, or "". */
export function lastWord(line: string): string {
  const m = /[\p{L}\p{M}\p{N}]+$/u.exec(line)
  return m ? m[0] : ""
}

/**
 * A dictated text, fixed without a model: the gate dictionary over the whole text, then each word against the known terms.
 * A word that is itself known is never touched.
 */
export function polishDictation(text: string, vocab: Vocab, known: KnownTerms): string {
  const c = correct(text, vocab).text
  return c.replace(/[\p{L}\p{M}]+/gu, (w) => fixWord(w, vocab, known)?.to ?? w)
}

/** At most `max` changed word groups of a dictation that stayed short (three words a side): what the person's edit teaches. */
export function editPairs(pairs: { heard: string; sent: string }[], max = 5): { heard: string; sent: string }[] {
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
  return pairs.filter((p) => p.heard.trim() && p.sent.trim() && words(p.heard) <= 3 && words(p.sent) <= 3).slice(0, max)
}

/** What the composer needs to correct, complete and detect while the person types or dictates. */
export interface SpellKit {
  vocab: Vocab | null
  known: KnownTerms
  detect: DetectSources
  /** `from→to` pairs undone this session: they are not offered again. */
  rejected: Set<string>
}

/**
 * What the person changed in a dictation before sending it: word groups, at most five. Nothing when the sent text is
 * mostly something else (under 60% of the heard words survive): that is a new sentence, not a correction.
 */
export function editsOf(heard: string, sent: string): { heard: string; sent: string }[] {
  const words = (s: string) => s.split(/\s+/).map((w) => normWord(w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))).filter(Boolean)
  const h = words(heard)
  if (!h.length || heard.trim() === sent.trim()) return []
  const s = new Set(words(sent))
  const kept = h.filter((w) => s.has(w)).length
  if (kept / h.length < 0.6) return []
  return editPairs(wordDiff(heard, sent))
}
