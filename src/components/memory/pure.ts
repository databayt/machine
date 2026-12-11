// memory — what the screens decide from a proposal list. Pure: no React, no IPC (node --test src/components/memory/pure.test.ts).
import type { Copy } from "../chat/config.ts"
import { copy } from "./config.ts"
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

/** The four tabs of the Memory screen, in the sidebar's order. */
export const SCOPES = ["me", "team", "org", "claude"] as const
export type Scope = (typeof SCOPES)[number]

/** The scope an address names; anything else is `me`. */
export const scopeOf = (v: string | null | undefined): Scope => (SCOPES as readonly string[]).includes(v ?? "") ? (v as Scope) : "me"

/** Which tab a fact belongs to: the team's shared facts are `team`, the company's `org`, the ones imported from Claude Code's project folders `claude`, the rest `me`. */
export function groupOf(row: MemoryRow): Scope {
  if (row.scope === "org") return "org"
  if (row.scope === "team") return "team"
  return /[\\/]\.claude[\\/]projects[\\/]/.test(row.source ?? "") ? "claude" : "me"
}

export const inScope = (rows: MemoryRow[], scope: Scope): MemoryRow[] => rows.filter((r) => groupOf(r) === scope)

/** A fact written on this computer is forgotten, a team fact is retired (its file stays, closed, for everyone); the other tabs are read only. */
export const canForget = (row: MemoryRow): boolean => groupOf(row) === "me" || groupOf(row) === "team"

/** The open fact: a slug in the tab's list. */
export const factBySlug = (rows: MemoryRow[], slug: string | null): MemoryRow | null => (slug ? (rows.find((r) => r.slug === slug) ?? null) : null)

/** `/en/memory/?scope=org&item=pilot-price`; no scope is the first tab. */
export function memoryHref(lang: string, scope: Scope = "me", item?: string | null): string {
  return `/${lang}/memory/?scope=${scope}${item ? `&item=${encodeURIComponent(item)}` : ""}`
}

/** The sidebar's Memory node: what this computer remembers (its own facts, the team's, the company's, Claude Code's), a tab per scope. Inside the app only. */
export function memoryNode(label: Copy) {
  return { id: "memory", label, href: (l: string) => memoryHref(l), children: SCOPES.map((id) => ({ id, label: copy.scopes[id], href: (l: string) => memoryHref(l, id) })) }
}
