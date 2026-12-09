// network — the TS face of mod.rs (IPC to the local Rust plugin). Null outside the machine app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { forget, shared } from "@/lib/once"

import type { HealthReport, MachineRequest, MessagesResponse, TeamResponse } from "./types"

/** The inbox (unread first): notes, jobs and nudges sent to this login. Reading marks them read. Null outside the app. */
export async function getMessages(): Promise<MessagesResponse | null> {
  if (!isTauri()) return null
  return shared("network:messages", 2_000, () => invoke<MessagesResponse>("plugin:network|messages"))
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

/** Every machine of a department, from kun; no department = the whole roster in one call (cached, refreshed behind). */
export async function getTeam(department?: string): Promise<TeamResponse | null> {
  if (!isTauri()) return null
  return invoke<TeamResponse>("plugin:network|team", { department: department ?? null })
}

/** Grants or renews (true) or ends (false) the lease that keeps `team://live` (the whole roster) flowing; no payload. */
export async function teamWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:network|team_watch", { on })
}

/** The same for the inbox: `messages://live`. */
export async function messagesWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:network|messages_watch", { on })
}

/** Stores the machine token in the OS credential store. It is never read back. */
export async function setMachineToken(token: string): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:network|set_token", { token })
  forget("network:has_token")
}

export async function hasMachineToken(): Promise<boolean> {
  if (!isTauri()) return false
  return shared("network:has_token", 2_000, () => invoke<boolean>("plugin:network|has_token"))
}

/** Registers this machine with kun through the signed-in `gh` account and stores its token. Returns the login; rejects with a code (`gh_not_signed_in`, `bad_github_token`, `login_taken`, `not_in_databayt`, `unreachable`). */
export async function registerMachine(): Promise<string | null> {
  if (!isTauri()) return null
  return invoke<string>("plugin:network|register").finally(() => forget("network:has_token"))
}

// ----------------------------------------------------------------------------- requests to Abdout

/** Asks Abdout for an errand (`github.invite`, `crm.user` with a workspace, ...); kun answers the open one when it was asked already. */
export async function requestCreate(type: string, workspace: string | null): Promise<MachineRequest> {
  if (!isTauri()) throw new Error("requests need the machine app")
  return invoke<MachineRequest>("plugin:network|request_create", { kind: type, workspace })
}

/** This login's own requests, newest first; empty outside the app. */
export async function requestsMine(): Promise<MachineRequest[]> {
  if (!isTauri()) return []
  return invoke<MachineRequest[]>("plugin:network|requests_mine")
}

/** A lead's answer to a pending request. Rejects with a "only a lead" message for a login that may not decide. */
export async function requestDecide(id: string, decision: "approve" | "decline", note?: string): Promise<MachineRequest> {
  if (!isTauri()) throw new Error("requests need the machine app")
  return invoke<MachineRequest>("plugin:network|request_decide", { id, decision, note: note ?? null })
}
