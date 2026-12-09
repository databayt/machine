// ondevice — what the Rust side (ondevice/mod.rs) answers: where the 2B's download is. Hand-written, as front/types.ts is.

/** `none` not installed · `downloading` · `paused` (also a dropped connection, and "everything is here, not yet timed") ·
 *  `preparing` (checking, unpacking, timing one decision) · `ready` · `slow` (installed, this computer cannot carry it) ·
 *  `failed` · `unsupported` (no build for this computer's system). */
export type LocalState = "none" | "downloading" | "paused" | "preparing" | "ready" | "slow" | "failed" | "unsupported"

export interface LocalStatus {
  state: LocalState
  percent: number
  done_mb: number
  total_mb: number
  /** `slow` / `memory` for the `slow` state; for `failed`: `network`, `disk_full`, `checksum`, `disk`, `unpack`, `occupied`, `does_not_run`. */
  reason: string | null
  /** The time of the fixed decision the fit check took, in ms. */
  fit_ms: number | null
  /** The 2B's server is up and ours: a decision starts without a start-up wait. Absent from an older app (read as false). */
  serving?: boolean
}
