// limits — the TS face of mod.rs (Tauri IPC). Outside the app, or when the statusline wrote nothing fresh, it is null.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Limits } from "./types"

export type { Limits, LimitWindow } from "./types"

/** The plan's usage windows the kun statusline last wrote (fresh within six hours), or null. */
export async function readLimits(): Promise<Limits | null> {
  if (!isTauri()) return null
  try {
    return await invoke<Limits | null>("plugin:limits|limits")
  } catch {
    return null
  }
}
