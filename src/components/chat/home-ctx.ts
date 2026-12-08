// chat — plain-data builders for the home's context vector: the target the chat sends to, the terms the box may name, and the
// pool as the ranker takes it. Pure: no React, no IPC (node --test src/components/chat/home-ctx.test.ts).
import { type DetectSources, type KnownTerms, detectTerms, knownTerms } from "../gate/spell.ts"
import type { PoolEntry, Vocab } from "../gate/types.ts"
import type { ChatTarget } from "./context-vector.ts"
import type { PoolItem } from "./score.ts"

/** The stored target (`kun`, `agent:codex`, `seat:chatgpt`) as the vector holds it. */
export function targetCtx(stored: string): ChatTarget {
  if (stored.startsWith("agent:")) return { kind: "driver", id: stored.slice(6) || "claude" }
  if (stored.startsWith("seat:")) return { kind: "seat", id: stored.slice(5) }
  return { kind: "kun", id: "kun" }
}

interface Named {
  name: string
  title?: string
  title_ar?: string | null
}
interface CatalogLike {
  id: string
  name: string
}

export interface TermInputs {
  catalog: readonly CatalogLike[]
  hidden?: readonly string[]
  repos: readonly { name: string; word?: string | null }[]
  blocks: readonly { name: string }[]
  depts: readonly (Named & { subs?: readonly Named[] })[]
  /** The person's own names (login, display name): never corrected away. */
  people?: readonly string[]
  vocab?: Vocab | null
  /** Sprint task titles dictation should know (`sprintWords` makes them: never a private task's). */
  sprintTitles?: readonly string[]
}

/** The titles of the sprint tasks that may be shown: a task is private unless it says `private === false` (an older kun sends no flag). */
export function sprintWords(tasks: readonly { title?: string | null; private?: boolean | null }[] | null | undefined): string[] {
  const out: string[] = []
  for (const t of tasks ?? []) {
    const title = (t.title ?? "").trim()
    if (t.private === false && title) out.push(title)
  }
  return [...new Set(out)]
}

const names = (list: readonly Named[]): string[] => list.flatMap((x) => [x.name, x.title ?? "", x.title_ar ?? ""]).filter(Boolean)

/** The terms the text may name, by kind (for detection and underline). */
export function detectSources(i: TermInputs): DetectSources {
  const hidden = new Set(i.hidden ?? [])
  const skills = i.catalog.filter((c) => c.id.startsWith("skill:") && !hidden.has(c.id) && !hidden.has(c.name)).map((c) => c.name)
  return {
    repos: [...new Set(i.repos.flatMap((r) => [r.name, r.word ?? ""]).filter(Boolean))],
    blocks: i.blocks.map((b) => b.name),
    skills,
    subs: [...new Set(i.depts.flatMap((d) => names(d.subs ?? [])))],
    depts: [...new Set(names(i.depts))],
  }
}

/** The known-terms set for live spelling: skills, agents, repos, blocks, departments, subs, the person's names, the gate vocabulary. */
export function buildKnown(i: TermInputs): KnownTerms {
  const hidden = new Set(i.hidden ?? [])
  const of = (prefix: string) => i.catalog.filter((c) => c.id.startsWith(prefix) && !hidden.has(c.id) && !hidden.has(c.name)).map((c) => c.name)
  const d = detectSources(i)
  return knownTerms({
    // Sprint titles join the everyday terms, not the names: a word of a title is never "corrected", and it is reached only by a
    // swapped pair of letters, so "school" never turns into "schools".
    skills: [...of("skill:"), ...(i.sprintTitles ?? [])],
    agents: of("agent:"),
    repos: d.repos,
    blocks: d.blocks,
    depts: d.depts,
    subs: d.subs,
    team: [...(i.people ?? [])],
    hotwords: i.vocab?.hotwords ?? [],
    dictionary: i.vocab?.dictionary ?? {},
  })
}

/** The distinct terms the text names, in the order they appear: the vector's `typed`. */
export function typedTerms(text: string, sources: DetectSources): string[] {
  if (!text.trim()) return []
  return [...new Set(detectTerms(text, sources).map((d) => d.term))]
}

export const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/** This department's repeated whole prompts, as the ranker's pool. */
export function poolItems(list: readonly PoolEntry[], dept: string, minCount = 2): PoolItem[] {
  return list
    .filter((e) => e.kind === "prompt" && e.dept === dept && e.count >= minCount && e.text.trim())
    .map((e) => ({ text: e.text, count: e.count, lastMs: e.last ? Date.parse(e.last) || 0 : 0 }))
}

/**
 * The app route of an `open` option for the router: `/sales` in `ar` is `/ar/sales/`. Only a plain in-app path counts;
 * a URL, a protocol-relative path or a `..` is refused (null).
 */
export function openHref(lang: string, route: string | null | undefined): string | null {
  const r = (route ?? "").trim()
  if (!r.startsWith("/") || r.startsWith("//") || r.includes("..") || r.includes(":") || /[\s\\]/.test(r)) return null
  const path = r.replace(/\/+$/, "")
  return `/${lang}${path}/`
}
