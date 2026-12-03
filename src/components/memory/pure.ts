// memory — what the screens decide from a proposal list. Pure: no React, no IPC (node --test src/components/memory/pure.test.ts).
import type { BrainProposal } from "./types.ts"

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
