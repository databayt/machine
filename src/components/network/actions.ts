// network — the TS face of rust.rs (IPC to the local Rust plugin). Null outside the machine app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { HealthReport, MessagesResponse, TeamResponse } from "./types"

/** The inbox (unread first): notes, jobs and nudges sent to this login. Reading marks them read. Null outside the app. */
export async function getMessages(): Promise<MessagesResponse | null> {
  if (!isTauri()) return null
  return invoke<MessagesResponse>("plugin:network|messages")
}

/** The last health report, or null before the first check (and outside the app). */
export async function getHealth(): Promise<HealthReport | null> {
  if (!isTauri()) return null
  return invoke<HealthReport | null>("plugin:network|health")
}

/** Runs a check-and-heal pass now. */
export async function checkNow(): Promise<HealthReport | null> {
  if (!isTauri()) return null
  return invoke<HealthReport>("plugin:network|check_now")
}

/** Every machine of a department, from kun. */
export async function getTeam(department: string): Promise<TeamResponse | null> {
  if (!isTauri()) return null
  return invoke<TeamResponse>("plugin:network|team", { department })
}

/** Stores the machine token in the OS credential store. It is never read back. */
export async function setMachineToken(token: string): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:network|set_token", { token })
}

export async function hasMachineToken(): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>("plugin:network|has_token")
}

/** Registers this machine with kun through the signed-in `gh` account and stores its token. Returns the login; rejects with a code (`gh_not_signed_in`, `bad_github_token`, `login_taken`, `not_in_databayt`, `unreachable`). */
export async function registerMachine(): Promise<string | null> {
  if (!isTauri()) return null
  return invoke<string>("plugin:network|register")
}
