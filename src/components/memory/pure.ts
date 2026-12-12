// memory — what the screens decide from a proposal list. Pure: no React, no IPC (node --test src/components/memory/pure.test.ts).
import type { BrainProposal, MemoryRow } from "./types.ts"

/** The statuses kun uses, in the order the chips run. */
export const STATUSES = ["pending", "accepted", "rejected", "applied"] as const

/** Whether the person may accept or reject it now: kun says they may, and it is still pending. */
export const canAct = (p: BrainProposal): boolean => p.canDecide && p.status === "pending"

/** What the list shows first: the ones waiting on this person, then the other pending ones, then the rest; newest first inside each. */
export function orderProposals(list: BrainProposal[]): BrainProposal[] {
  const rank = (p: BrainProposal) => (canAct(p) ? 0 : p.status === "pending" ? 1 : 2)
  return [...list].sort((a, b) => rank(a) - rank(b) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
}

export const proposalById = (list: BrainProposal[], id: string | null): BrainProposal | null => (id ? (list.find((p) => p.id === id) ?? null) : null)

/** The chip's tone: pending is amber, accepted and applied green, rejected red, anything kun adds later neutral. */
export function toneOf(status: string): "wait" | "ok" | "no" | "none" {
  if (status === "pending") return "wait"
  if (status === "accepted" || status === "applied") return "ok"
  if (status === "rejected") return "no"
  return "none"
}

/** How many proposals wait on this person. */
export const waitingCount = (list: BrainProposal[]): number => list.filter(canAct).length

/** The first line of a fact's body with its markdown marks removed: a card's hint. */
export function hintOf(body: string): string {
  const line = body.split("\n").map((l) => l.trim()).find((l) => l) ?? ""
  return line.replace(/[*_`#>]/g, "").trim()
}

/** Where a fact came from: kun's own (`kun`), the team's shared folder (`team`), Claude Code, Codex, Gemini or the import folder (read only), or written on this computer (`mac`). */
export const SOURCES = ["mac", "team", "kun", "claude", "codex", "gemini", "import"] as const
export type Source = (typeof SOURCES)[number]

export function sourceOf(row: MemoryRow): Source {
  if (row.scope === "org") return "kun"
  if (row.scope === "team") return "team"
  const at = row.source ?? ""
  if (/[\\/]\.claude[\\/]projects[\\/]/.test(at)) return "claude"
  if (/[\\/]\.codex[\\/]/.test(at)) return "codex"
  if (/[\\/]\.gemini[\\/]/.test(at)) return "gemini"
  if (/[\\/]\.kun[\\/]memory[\\/]import[\\/]/.test(at) || /[\\/]memory[\\/]import[\\/]/.test(at)) return "import"
  return "mac"
}

/** A fact written on this computer is forgotten, a team fact is retired (its file stays, closed, for everyone); every import is read only. */
export const canForget = (row: MemoryRow): boolean => sourceOf(row) === "mac" || sourceOf(row) === "team"

/** The one list: the facts matching the search (title or body, case-folded), the most important first, the newest first inside each. */
export function listFacts(rows: MemoryRow[], query: string): MemoryRow[] {
  const q = query.trim().toLowerCase()
  const hit = (r: MemoryRow) => !q || r.title.toLowerCase().includes(q) || r.body.toLowerCase().includes(q)
  return rows.filter(hit).sort((a, b) => b.importance - a.importance || b.validFrom - a.validFrom || b.id - a.id)
}

/** The open fact: a slug in the list. */
export const factBySlug = (rows: MemoryRow[], slug: string | null): MemoryRow | null => (slug ? (rows.find((r) => r.slug === slug) ?? null) : null)

/** `/en/settings/?view=memory&item=pilot-price`: the memory lives in Settings. */
export function memoryHref(lang: string, item?: string | null): string {
  return `/${lang}/settings/?view=memory${item ? `&item=${encodeURIComponent(item)}` : ""}`
}
