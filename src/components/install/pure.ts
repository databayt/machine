// install — the decisions the screen and the launch gate make, pure so they test without a window.
import type { InstallSnapshot, Stage } from "./types"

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

/** The screen starts the install by itself once, when nothing has run yet and the catalog is missing. */
export function shouldAutoStart(snap: InstallSnapshot | null, catalogFound: boolean): boolean {
  return !!snap && !catalogFound && !snap.running && snap.stage === "idle"
}

export type Row = { id: string; state: "ok" | "fail"; message: string | null }

/** Checklist rows in the order the steps finished; the person's own wording comes from `label`. */
export function rows(snap: InstallSnapshot): Row[] {
  return snap.items.map((i) => ({ id: i.id, state: i.ok ? "ok" : "fail", message: i.message }))
}

const ORDER: Stage[] = ["idle", "fetching", "privileged", "bootstrap", "done"]

/** 0..1 for the thin bar: the stage, then the phase inside the bootstrap (phases run 1..5). */
export function fraction(snap: InstallSnapshot): number {
  if (snap.stage === "done") return 1
  const i = Math.max(0, ORDER.indexOf(snap.stage))
  if (snap.stage === "bootstrap") return Math.min(0.95, 0.4 + Math.min(snap.phase, 5) * 0.11)
  return i * 0.15
}
