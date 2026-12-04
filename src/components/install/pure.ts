// install — the decisions the screen and the launch gate make, pure so they test without a window.
import type { InstallSnapshot, Item, Pick, RepairState, Stage } from "./types"

/** The three prompts the whole install should cost a person (password, GitHub, Claude). */
export const TOUCH_TARGET = 3

export type LaunchTarget = "install" | "settings" | null

/**
 * Where the app goes on launch. No readiness catalog means kun is not on this computer: Install runs it.
 * With the catalog, a red doctor sends to Setup (Settings); anything else stays on the chat home.
 */
export function launchTarget(v: { catalogFound: boolean; level?: string | null }): LaunchTarget {
  if (!v.catalogFound) return "install"
  return v.level === "red" ? "settings" : null
}

/** The phases the scripts name, in the order the checklist shows them (mirrors rust.rs `PHASES`). */
export const PHASES = ["brain", "privileged", "foundation", "github", "agents", "kun"] as const

/** The position of a phase; a name nobody knows goes last. */
export function phaseRank(phase: string): number {
  const i = (PHASES as readonly string[]).indexOf(phase)
  return i < 0 ? PHASES.length : i
}

/** What the person is asked first: nothing has run, no answer is saved, and kun is not here yet. */
export function needsPick(snap: InstallSnapshot | null, catalogFound: boolean): boolean {
  return !!snap && !catalogFound && !snap.running && snap.stage === "idle" && !snap.resume
}

/** The screen carries on by itself once, only when a restart cut a run short (the pick is saved). */
export function shouldAutoStart(snap: InstallSnapshot | null, catalogFound: boolean): boolean {
  return !!snap && !catalogFound && !snap.running && snap.stage === "idle" && snap.resume && snap.pick !== null
}

export type RowState = "ok" | "fixed" | "fixing" | "fail"
export type Row = { id: string; phase: string; state: RowState; message: string | null }

/** One row's words: what kind of line it is, and the failure text to show (the brain's last line when it gave up). */
export function rowOf(i: Item): Row {
  const repair: RepairState | null = i.repair
  if (i.ok) return { id: i.id, phase: i.phase, state: repair?.kind === "fixed" ? "fixed" : "ok", message: null }
  if (repair?.kind === "fixing") return { id: i.id, phase: i.phase, state: "fixing", message: i.message }
  return { id: i.id, phase: i.phase, state: "fail", message: repair?.kind === "gave" ? repair.message : i.message }
}

/** Checklist rows by phase (brain first), and in the order the steps finished inside a phase. */
export function rows(snap: InstallSnapshot): Row[] {
  return snap.items
    .map((item, order) => ({ row: rowOf(item), order }))
    .sort((a, b) => phaseRank(a.row.phase) - phaseRank(b.row.phase) || a.order - b.order)
    .map((x) => x.row)
}

/** 0..1 for the thin bar: fetching, then how far along the phases the run has started. */
export function fraction(snap: InstallSnapshot): number {
  if (snap.stage === "done") return 1
  if (snap.stage === "idle") return 0
  if (snap.phases.length === 0) return snap.stage === "fetching" ? 0.05 : 0.1
  const furthest = Math.max(...snap.phases.map((p) => phaseRank(p.phase)))
  return Math.min(0.95, 0.1 + (Math.min(furthest, PHASES.length - 1) + 1) * 0.14)
}

/** The ready AI helpers, in a stable order for the line "AI helper ready". */
export function readyBrains(snap: InstallSnapshot): string[] {
  const order = ["codex", "claude", "agy", "opencode"]
  return [...snap.brain].sort((a, b) => order.indexOf(a) - order.indexOf(b))
}

/** Whether the person is needed right now: a page's your-turn line, or a link and code to use. */
export function needsPerson(snap: InstallSnapshot | null): boolean {
  return !!snap && snap.running && (snap.tasks.length > 0 || snap.auth !== null)
}

/** The four answers to "Which AI do you use?", in the order shown. */
export const PICKS: Pick[] = ["codex", "claude", "agy", "none"]

export type { Stage }
