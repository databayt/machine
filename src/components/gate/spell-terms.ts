// gate — the terms live spelling knows: the repos, blocks, skills, subs and names the text may mention (never "corrected" away,
// and the targets of a fix), folded for matching. Deterministic and local: no model, so private text never leaves the computer.
// Pure: no React, no IPC (node --test src/components/gate/spell.test.ts).
import { normWord } from "../chat/keywords.ts"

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

export interface Meta {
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

export const isWordy = (w: string) => /^[\p{L}\p{M}]+$/u.test(w)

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

export const metaOf = (known: KnownTerms): Meta => {
  const m = META.get(known)
  if (m) return m
  const display = new Map([...known].map((k) => [k, k]))
  const folded = new Map([...known].map((k) => [extraFold(k), k]))
  return { display, folded }
}
