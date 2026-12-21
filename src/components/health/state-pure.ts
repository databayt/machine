// health — what the "Kun app" card and the bell say about an update. Pure (node --test src/components/health/state-pure.test.ts).
import type { UpdateInfo, UpdateStatus } from "./types.ts"

/** `current`: nothing to do. `waiting`: a newer version is coming down or ready, and installs by itself. */
export type UpdateState = "current" | "waiting" | "failed"

type Seen = Pick<UpdateInfo, "staged" | "version"> | null

export function updateState(update: Seen, status: Pick<UpdateStatus, "lastError"> | null): UpdateState {
  if (update?.staged) return "waiting"
  if (status?.lastError) return "failed"
  return update ? "waiting" : "current"
}

/** The version that could not install itself, for the bell. A check that failed (offline) is not one: it names the running version. */
export function failedVersion(update: Seen, status: Pick<UpdateStatus, "lastError"> | null): string | null {
  return update && !update.staged && status?.lastError?.version === update.version ? update.version : null
}
