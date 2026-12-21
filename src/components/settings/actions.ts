// settings — the TS face of mod.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import { note, settingChanges } from "../intent/doing-pure"
import type { DriverStatus } from "../driver/types"
import type { Settings } from "./types"

/** The settings as last read or saved, to name what a save changed. */
let last: Settings | null = null

export async function loadSettings(): Promise<Settings | null> {
  if (!isTauri()) return null
  return (last = await invoke<Settings>("plugin:settings|load_settings"))
}

/** Rust validates again; resolves with the stored (trimmed) settings. */
export async function saveSettings(settings: Settings): Promise<Settings> {
  const was = last
  last = await invoke<Settings>("plugin:settings|save", { settings })
  for (const change of settingChanges(was as Record<string, unknown> | null, last as unknown as Record<string, unknown>)) note("setting", change)
  return last
}

export async function detectDrivers(): Promise<DriverStatus[]> {
  if (!isTauri()) return []
  return invoke<DriverStatus[]>("plugin:settings|detect")
}
