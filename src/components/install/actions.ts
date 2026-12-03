// install — the TS face of rust.rs (Tauri IPC). Outside the machine app every read is empty.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Rect } from "../web/types"
import type { InstallEvent, InstallSnapshot } from "./types"

export type { InstallEvent, InstallSnapshot } from "./types"

const P = "plugin:install|"

/** What the screen shows right now (also after a reload); null outside the app. */
export async function installState(): Promise<InstallSnapshot | null> {
  if (!isTauri()) return null
  return invoke<InstallSnapshot>(`${P}install_state`)
}

/** Starts the install; progress arrives as `install:event`. Rejects while one is already running. */
export async function installStart(): Promise<void> {
  if (isTauri()) await invoke(`${P}install_start`)
}

/** Stops the run that is going. */
export async function installCancel(): Promise<boolean> {
  return isTauri() ? invoke<boolean>(`${P}install_cancel`) : false
}

/** Lays the sign-in page over `rect` while a person must act. */
export async function installTaskPlace(rect: Rect): Promise<void> {
  if (isTauri()) await invoke(`${P}install_task_place`, { rect })
}

/** Calls `onEvent` for every `install:event`; returns the unsubscribe. */
export async function onInstallEvent(onEvent: (e: InstallEvent) => void): Promise<() => void> {
  if (!isTauri()) return () => {}
  const { listen } = await import("@tauri-apps/api/event")
  return listen<InstallEvent>("install:event", (e) => onEvent(e.payload))
}
