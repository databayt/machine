// health — the TS face of mod.rs (Tauri IPC). Outside the app there is nothing to update.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { onFresh } from "@/lib/fresh"
import { forget, shared } from "@/lib/once"

import type { LastError, UpdateInfo, UpdateStatus } from "./types"

export type { LastError, UpdateInfo, UpdateStatus }

let watching = false

/** The newer version, or null when this one is current (or outside the app). */
export async function updateCheck(): Promise<UpdateInfo | null> {
  if (!isTauri()) return null
  // The fresh answer replaces the last-known one the app showed at launch: a later read must not re-share the stale one.
  if (!watching) {
    watching = true
    onFresh("update://fresh", () => forget("update_check"))
  }
  return shared("update_check", 600_000, () => invoke<UpdateInfo | null>("plugin:health|update_check"))
}

/** This version, the last check's time and answer, and the last saved update failure (no network). */
export async function updateStatus(): Promise<UpdateStatus | null> {
  if (!isTauri()) return null
  return invoke<UpdateStatus>("plugin:health|update_status")
}

/** Downloads, verifies, installs and restarts. Only after the person confirms. */
export async function updateInstall(): Promise<void> {
  if (!isTauri()) throw new Error("updates need the machine app")
  return invoke<void>("plugin:health|update_install")
}

/** Restarts into the version already staged in the background (macOS, Linux: installed; Windows: installed by this restart). */
export async function updateRestart(): Promise<void> {
  if (!isTauri()) return
  return invoke<void>("plugin:health|update_restart")
}
