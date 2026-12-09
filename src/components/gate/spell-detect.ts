// gate — what the text names and what the person changed: the repos, blocks, skills, subs and departments in a text with their
// spans, and the word-level diff voice edits are learned from. Pure: no React, no IPC (node --test src/components/gate/spell.test.ts).
import { normWord, tokenize } from "../chat/keywords.ts"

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
