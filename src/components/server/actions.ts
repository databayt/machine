// server — the TS face of rust.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { ServerSettings } from "../settings/types"
import type { RunnerStatus, ServerStatus } from "./types"

/** This computer's server-mode state; null outside the machine app or when the call itself failed (read as not applied). */
export async function serverStatus(): Promise<ServerStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<ServerStatus>("plugin:server|server_status")
  } catch {
    return null
  }
}

/** Remember the time and the note while server mode is off. */
export async function serverChoose(minutes: number, message: boolean): Promise<ServerSettings> {
  return invoke<ServerSettings>("plugin:server|server_choose", { minutes, message })
}

/** Turn it on (or change the time): the system asks for the password. Rejects with one readable line when cancelled or failed. */
export async function serverApply(minutes: number, message: boolean): Promise<ServerStatus> {
  return invoke<ServerStatus>("plugin:server|server_apply", { minutes, message })
}

/** Put this computer back as it was. Rejects with one readable line when cancelled or failed. */
export async function serverRollback(): Promise<ServerStatus> {
  return invoke<ServerStatus>("plugin:server|server_rollback")
}

/** The task runner's switch; null outside the app or on a failed call (read as off and disabled). */
export async function runnerStatus(): Promise<RunnerStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<RunnerStatus>("plugin:server|runner_status")
  } catch {
    return null
  }
}

export async function runnerSet(on: boolean): Promise<RunnerStatus> {
  return invoke<RunnerStatus>("plugin:server|runner_set", { on })
}
