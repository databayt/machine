// gate — live spelling while typing and dictating: autocorrect on a word boundary and autocomplete of known terms.
// A word that is itself known is never touched. Deterministic and local: no model, so private text never leaves the computer.
// Pure: no React, no IPC (node --test src/components/gate/spell.test.ts).
import { normWord } from "../chat/keywords.ts"
import { correct } from "./pure.ts"
import { type KnownTerms, extraFold, isWordy, metaOf } from "./spell-terms.ts"
import type { Vocab } from "./types.ts"

// ---- distance ---------------------------------------------------------------------------------------

/** Optimal-string-alignment (Damerau-Levenshtein with adjacent transpositions). */
export function distance(a: string, b: string): number {
  const n = a.length
  const m = b.length
  if (!n) return m
  if (!m) return n
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => [i, ...new Array<number>(m).fill(0)])
  for (let j = 0; j <= m; j++) d[0]![j] = j
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1)
      d[i]![j] = v
    }
  }
  return d[n]![m]!
}

/** How a one-edit difference happens. */
function oneEdit(a: string, b: string): "sub" | "ins" | "del" | "trans" | null {
  if (a.length === b.length) {
    let diff = 0
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++
    return diff === 1 ? "sub" : diff === 2 ? "trans" : null
  }
  return a.length < b.length ? "ins" : "del"
}

/** A trailing-letters difference (plural, tense): a different word, not a typo. */
const prefixRelated = (a: string, b: string) => a.startsWith(b) || b.startsWith(a)

/** Edit budget for a word: 1 for 4-6 letters, 2 for 7 or more, none under 4. */
const budget = (len: number) => (len < 4 ? 0 : len <= 6 ? 1 : 2)

/** The word in the case of the one it replaces: "Hogwrts" -> "Hogwarts", "HOGWRTS" -> "HOGWARTS". */
function inCase(word: string, fix: string): string {
  if (word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase()) return fix.toUpperCase()
  const first = word[0]!
  if (first !== first.toLowerCase() && first === first.toUpperCase()) return fix[0]!.toUpperCase() + fix.slice(1)
  return fix
}

/** Ordinary English words, spelled right: none of them is ever changed. Empty until the app hands its list over. */
let real: ReadonlySet<string> = new Set()
export const setRealWords = (words: Iterable<string>): void => {
  real = new Set(words)
}
export const hasRealWords = (): boolean => real.size > 0

export interface WordFix {
  to: string
  how: "dictionary" | "fold" | "edit"
}

/**
 * A fix for one word, or null. In order: the gate dictionary (exact), Arabic/Latin folding onto a known term, then a
 * Damerau-Levenshtein neighbour among the known terms (1 edit for 4-6 letters, 2 for 7 or more, the one best match only;
 * never under 4 letters; substitutions only from 7 letters; the first letter and the word's stem must agree). A word that
 * is itself known, an ordinary English word, a number, or one with digits is never touched.
 */
export function fixWord(word: string, vocab: Vocab, known: KnownTerms): WordFix | null {
  if (!word || !isWordy(word)) return null
  const n = normWord(word)
  if (!n || known.has(n) || real.has(word.toLowerCase())) return null
  const dict = correct(word, vocab)
  if (dict.text !== word) return { to: dict.text, how: "dictionary" }

  const meta = metaOf(known)
  const f = extraFold(word)
  const folded = meta.folded.get(f)
  if (folded && folded !== n) return { to: inCase(word, meta.display.get(folded) ?? folded), how: "fold" }

  const max = budget(n.length)
  if (!max) return null
  let best = Infinity
  let hits: string[] = []
  const names = meta.names ?? known
  for (const k of known) {
    if (k.length < 4 || Math.abs(k.length - n.length) > max || k[0] !== n[0] || prefixRelated(k, n)) continue
    const dist = distance(n, k)
    if (dist === 0 || dist > max) continue
    // 4-6 letters: transpositions, insertions and deletions only (a substitution is too often another real word: text/tech).
    if (n.length <= 6 && dist === 1 && oneEdit(n, k) === "sub") continue
    // An everyday term (a skill like "chat", "deploy") is reached only by a swapped pair ("deplyo"); an added or
    // dropped letter toward it is usually another real word ("chart"). Names take any edit within budget.
    if (!names.has(k) && !(n.length === k.length && dist === 1)) continue
    if (dist < best) { best = dist; hits = [k] } else if (dist === best) hits.push(k)
  }
  if (hits.length !== 1) return null
  return { to: inCase(word, meta.display.get(hits[0]!) ?? hits[0]!), how: "edit" }
}

export interface LastFix {
  text: string
  caret: number
  fix: { from: string; to: string; start: number; end: number; how: WordFix["how"] }
}

const LETTER = /[\p{L}\p{M}\p{N}]/u
const GLUE = /[\/\\@#_:.\-~=&%$+]/

/**
 * The word just completed before `caret`, fixed. Call it when a space or punctuation was typed: the character before the
 * caret is the delimiter. Returns the new text and caret, and the fix (for the flash and the undo). A word glued to a path,
 * URL, handle, file name or hyphen is left alone, and so is any `from→to` pair the person has rejected.
 */
export function fixLast(text: string, caret: number, vocab: Vocab, known: KnownTerms, rejected: ReadonlySet<string> = new Set()): LastFix | null {
  if (caret < 2 || caret > text.length) return null
  const delim = text[caret - 1]!
  if (LETTER.test(delim)) return null
  let end = caret - 1
  while (end > 0 && !LETTER.test(text[end - 1]!) && !/\s/.test(text[end - 1]!)) end--
  let start = end
  while (start > 0 && LETTER.test(text[start - 1]!)) start--
  if (start === end) return null
  // Glued to something that is not prose.
  if (start > 0 && GLUE.test(text[start - 1]!)) return null
  if (end < text.length && /[\/\\@#_:]/.test(text[end]!)) return null
  if (end < caret - 1 && /[\/\\@#_:.]/.test(text.slice(end, caret - 1)) && /[\p{L}\p{N}]/u.test(text[end + 1] ?? "")) return null
  const word = text.slice(start, end)
  if (/\p{N}/u.test(word)) return null
  const fix = fixWord(word, vocab, known)
  if (!fix) return null
  if (rejected.has(`${word}→${fix.to}`) || rejected.has(`${word.toLowerCase()}→${fix.to.toLowerCase()}`)) return null
  return {
    text: text.slice(0, start) + fix.to + text.slice(end),
    caret: caret + (fix.to.length - word.length),
    fix: { from: word, to: fix.to, start, end: start + fix.to.length, how: fix.how },
  }
}

export interface TermCompletion {
  term: string
  /** What to add after the prefix, when the term starts with it as typed; else "". */
  tail: string
}

/** The best known term that starts with `prefix` (3 letters or more): the shortest, then alphabetical. */
export function completeTerm(prefix: string, known: KnownTerms): TermCompletion | null {
  const p = prefix.trim()
  if (p.length < 3 || !isWordy(p)) return null
  const pn = normWord(p)
  const meta = metaOf(known)
  let best: string | null = null
  for (const k of known) {
    if (k === pn || !k.startsWith(pn)) continue
    if (best === null || k.length < best.length || (k.length === best.length && k < best)) best = k
  }
  if (best === null) return null
  const term = meta.display.get(best) ?? best
  return { term, tail: term.toLowerCase().startsWith(p.toLowerCase()) ? term.slice(p.length) : "" }
}
