// support — what the Reports board's data means for the screen (no React, no IPC, so node can test it).
import type { Board, BoardRow } from "../reports/types.ts"

/** The stages in the order the board lists them (the same list the Rust side sorts by). */
export const STAGES = ["new", "investigating", "fixing", "tonight", "shipped", "held", "rejected", "support"] as const
export type Stage = (typeof STAGES)[number]
export const stageOf = (v: string | null): Stage | null => STAGES.find((s) => s === v) ?? null

/** The board is read again this often while it is on screen. */
export const POLL_MS = 30_000

/** Where the older views land: the open list is New, the accepted list is Investigating, the fixing list is Fixing. */
const VIEW_STAGE: Record<string, Stage> = { reports: "new", accepted: "investigating", fixing: "fixing" }
export const stageOfView = (view: string | null): Stage => (view !== null && Object.hasOwn(VIEW_STAGE, view) ? VIEW_STAGE[view] : "new")

/** The stage to show: the one asked for, else the first with something in it that needs a person (held, then new), else New. */
export function pickStage(rows: BoardRow[], asked: string | null): Stage {
  const named = stageOf(asked)
  if (named) return named
  return rows.some((r) => r.stage === "held") ? "held" : "new"
}

export function counts(rows: BoardRow[]): Record<Stage, number> {
  const n = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>
  for (const r of rows) {
    const s = stageOf(r.stage)
    if (s) n[s] += 1
  }
  return n
}

export const inStage = (rows: BoardRow[], stage: Stage): BoardRow[] => rows.filter((r) => r.stage === stage)
export const rowByKey = (rows: BoardRow[], key: string | null): BoardRow | null => (key ? (rows.find((r) => r.key === key) ?? null) : null)

/** A person can take a report that is new or held, and can reject one that has not gone to a fix. Both need an issue to act on. */
export const canTake = (r: BoardRow): boolean => r.number !== null && (r.stage === "new" || r.stage === "held")
export const canReject = (r: BoardRow): boolean => r.number !== null && (r.stage === "new" || r.stage === "held" || r.stage === "investigating")
/** Undo needs a decision to undo and a service ref, and is refused once the night's batch has the fix. */
export const canUndo = (r: BoardRow): boolean => r.ref !== null && r.number !== null && r.decided && !r.locked
export const hasDetail = (r: BoardRow): boolean => r.ref !== null

/** `hogwarts#12`, or the ref of a report with no issue yet. */
export const refName = (r: Pick<BoardRow, "repo" | "number" | "key">): string => (r.number !== null ? `${r.repo}#${r.number}` : r.key)

/** The line under a row's title: its why in the page's language, else the other one. */
export const whyOf = (r: Pick<BoardRow, "whyEn" | "whyAr">, isAr: boolean): string => (isAr ? r.whyAr || r.whyEn : r.whyEn || r.whyAr)

/** Whether the judge is paused, and the sentence's parts. */
export const pausedBy = (b: Pick<Board, "paused">): { who: string; why: string } | null => (b.paused ? { who: b.paused.by, why: b.paused.why } : null)

/** The address of a stage tab or a report's detail, from the current query. */
export function addressOf(query: string, next: { stage?: Stage; item?: string | null }): string {
  const p = new URLSearchParams(query)
  if (next.stage) p.set("stage", next.stage)
  if (next.item === null) p.delete("item")
  else if (next.item) p.set("item", next.item)
  return p.toString()
}

/** What this computer lacks to make fixes, as a code the copy knows (`macos`, `sandbox`, `script`, `modules`), or null when it can fix. */
export const fixMissing = (b: Pick<Board, "fix">): "macos" | "sandbox" | "script" | "modules" | null => {
  const f = b.fix
  return f === "macos" || f === "sandbox" || f === "script" || f === "modules" ? f : null
}
