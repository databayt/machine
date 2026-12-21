// health — what the "Kun app" card and the bell say about an update. Pure (node --test src/components/health/state-pure.test.ts).
import type { UpdateInfo, UpdateStatus } from "./types.ts"

/** `current`: nothing to do. `waiting`: a newer version is coming down or ready, and installs by itself. */
export type UpdateState = "current" | "waiting" | "failed"

type Seen = Pick<UpdateInfo, "staged" | "version"> | null

export function updateState(update: Seen, status: Pick<UpdateStatus, "lastError"> | null): UpdateState {
  if (update?.staged && status?.lastError?.stage !== "exit-install") return "waiting"
  if (status?.lastError) return "failed"
  return update ? "waiting" : "current"
}

export type UpdateTrouble = { version: string; why: "failed" | "stuck" }

/**
 * What the bell says about an update; null while it needs nobody. A check that failed (offline) is no trouble: it names the
 * running version. `exit-install` (Windows) stands even when the update is downloaded again.
 */
export function updateTrouble(update: Seen, status: Pick<UpdateStatus, "lastError" | "stuck"> | null): UpdateTrouble | null {
  if (!update || !status) return null
  const e = status.lastError
  if (e?.version === update.version && (!update.staged || e.stage === "exit-install")) return { version: update.version, why: "failed" }
  return update.staged && status.stuck ? { version: update.version, why: "stuck" } : null
}
