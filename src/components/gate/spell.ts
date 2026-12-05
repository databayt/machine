// gate — live spelling while typing and dictating: autocorrect on a word boundary, autocomplete of known terms,
// detection of the repos, blocks, skills and subs the text names, and the word-level diff voice edits are learned from.
// Deterministic and local: no model, so private text never leaves the computer. A word that is itself known is never touched.
// Pure: no React, no IPC (node --test src/components/gate/spell.test.ts).
import { normWord, tokenize } from "../chat/keywords.ts"
import { correct } from "./pure.ts"
import type { Vocab } from "./types.ts"

export interface KnownSources {
  skills?: string[]
  agents?: string[]
  repos?: string[]
  blocks?: string[]
  depts?: string[]
  subs?: string[]
  /** Team members' names. */
  team?: string[]
  hotwords?: string[]
  /** The gate dictionary: its targets are known terms. */
  dictionary?: Record<string, string>
}

export type KnownTerms = Set<string>

interface Meta {
  /** normalised term -> the spelling to write. */
  display: Map<string, string>
  /** extra-folded term -> normalised term. */
  folded: Map<string, string>
  /** Terms a typo may be edited toward: names (repos, blocks, team, hotwords, learned fixes), not everyday words like a
   *  skill called "chat" or "check", which would eat real words ("chart"). */
  names?: Set<string>
}
const META = new WeakMap<Set<string>, Meta>()

/** Folds beyond `normWord`: hamza on waw and yaa, Persian letters, Latin accents. */
export function extraFold(w: string): string {
  return normWord(w)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ء/g, "")
    .replace(/ک/g, "ك")
    .replace(/[یې]/g, "ي")
    .replace(/ڤ/g, "ف")
}

const isWordy = (w: string) => /^[\p{L}\p{M}]+$/u.test(w)

/** The set of terms the text may name (normalised): never "corrected" away, and the targets of a fix. */
export function knownTerms(src: KnownSources): KnownTerms {
  const set: KnownTerms = new Set()
  const display = new Map<string, string>()
  const folded = new Map<string, string>()
  const names = new Set<string>()
  let naming = false
  const add = (term: string) => {
    for (const piece of [term.trim(), ...term.split(/[^\p{L}\p{M}\p{N}]+/u)]) {
      if (!piece || piece.length < 2 || !isWordy(piece)) continue
      const n = normWord(piece)
      if (!n) continue
      set.add(n)
      if (naming) names.add(n)
      if (!display.has(n)) display.set(n, piece)
      const f = extraFold(piece)
      if (!folded.has(f)) folded.set(f, n)
    }
  }
  for (const list of [src.skills, src.agents, src.depts, src.subs]) for (const t of list ?? []) add(t)
  naming = true
  for (const list of [src.repos, src.blocks, src.team, src.hotwords]) for (const t of list ?? []) add(t)
  for (const v of Object.values(src.dictionary ?? {})) for (const part of String(v).split(/\s+/)) add(part)
  META.set(set, { display, folded, names })
  return set
}

const metaOf = (known: KnownTerms): Meta => {
  const m = META.get(known)
  if (m) return m
  const display = new Map([...known].map((k) => [k, k]))
  const folded = new Map([...known].map((k) => [extraFold(k), k]))
  return { display, folded }
}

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

export interface WordFix {
  to: string
  how: "dictionary" | "fold" | "edit"
}

/**
 * A fix for one word, or null. In order: the gate dictionary (exact), Arabic/Latin folding onto a known term, then a
 * Damerau-Levenshtein neighbour among the known terms (1 edit for 4-6 letters, 2 for 7 or more, the one best match only;
 * never under 4 letters; substitutions only from 7 letters; the first letter and the word's stem must agree). A word that
 * is itself known, a number, or one with digits is never touched.
 */
export function fixWord(word: string, vocab: Vocab, known: KnownTerms): WordFix | null {
  if (!word || !isWordy(word)) return null
  const n = normWord(word)
  if (!n || known.has(n)) return null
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

// ---- detect -----------------------------------------------------------------------------------------

export type TermKind = "repo" | "block" | "skill" | "sub" | "dept"
export interface DetectSources {
  repos?: string[]
  blocks?: string[]
  skills?: string[]
  subs?: string[]
  depts?: string[]
}
export interface DetectedTerm {
  term: string
  kind: TermKind
  start: number
  end: number
}

const KIND_ORDER: TermKind[] = ["repo", "block", "skill", "sub", "dept"]
const SOURCE_KEY: Record<TermKind, keyof DetectSources> = { repo: "repos", block: "blocks", skill: "skills", sub: "subs", dept: "depts" }

/** The repos, blocks, skills, subs and departments the text names, with their spans. A span goes to the first kind that claims it. */
export function detectTerms(text: string, sources: DetectSources): DetectedTerm[] {
  const toks = tokenize(text)
  if (!toks.length) return []
  const out: DetectedTerm[] = []
  const taken = new Set<string>()
  for (const kind of KIND_ORDER) {
    for (const term of sources[SOURCE_KEY[kind]] ?? []) {
      const words = tokenize(term).map((t) => t.norm)
      if (!words.length || words.join("").length < 3) continue
      for (let i = 0; i + words.length <= toks.length; i++) {
        if (!words.every((w, k) => toks[i + k]!.norm === w)) continue
        const start = toks[i]!.start
        const end = toks[i + words.length - 1]!.end
        const key = `${start}:${end}`
        if (taken.has(key)) continue
        taken.add(key)
        out.push({ term, kind, start, end })
      }
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end)
}

// ---- voice edits ------------------------------------------------------------------------------------

const edge = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
const key = (w: string) => normWord(edge(w))

/**
 * What the person changed in dictated text: the changed word groups, aligned at word level (longest common subsequence).
 * Pure insertions and deletions teach nothing and are skipped.
 */
export function wordDiff(heard: string, sent: string): { heard: string; sent: string }[] {
  const A = heard.split(/\s+/).map(edge).filter(Boolean)
  const B = sent.split(/\s+/).map(edge).filter(Boolean)
  const ka = A.map(key)
  const kb = B.map(key)
  const n = A.length
  const m = B.length
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = ka[i] === kb[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!)
  const out: { heard: string; sent: string }[] = []
  let i = 0
  let j = 0
  let gapA: string[] = []
  let gapB: string[] = []
  const flush = () => {
    if (gapA.length && gapB.length) {
      if (gapA.length === gapB.length) for (let k = 0; k < gapA.length; k++) { if (key(gapA[k]!) !== key(gapB[k]!) || gapA[k] !== gapB[k]) out.push({ heard: gapA[k]!, sent: gapB[k]! }) }
      else out.push({ heard: gapA.join(" "), sent: gapB.join(" ") })
    }
    gapA = []
    gapB = []
  }
  while (i < n && j < m) {
    if (ka[i] === kb[j]) { flush(); i++; j++ }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) gapA.push(A[i++]!)
    else gapB.push(B[j++]!)
  }
  while (i < n) gapA.push(A[i++]!)
  while (j < m) gapB.push(B[j++]!)
  flush()
  return out.filter((p) => p.heard !== p.sent)
}
