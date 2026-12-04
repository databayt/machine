// sessions — the TS face of rust.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { CliSession, Session } from "./types"

export async function listSessions(): Promise<Session[]> {
  if (!isTauri()) return []
  return invoke<Session[]>("plugin:sessions|list")
}

export async function getSession(id: string): Promise<Session | null> {
  if (!isTauri()) return null
  return invoke<Session>("plugin:sessions|get", { id })
}

export async function renameSession(id: string, title: string): Promise<Session> {
  return invoke<Session>("plugin:sessions|rename", { id, title })
}

/** Re-files a session under another sub-department and block; overwrites both (`null` clears). */
export async function setSessionContext(id: string, sub: string | null, block: string | null): Promise<Session> {
  return invoke<Session>("plugin:sessions|set_context", { id, sub, block })
}

export async function removeSession(id: string): Promise<void> {
  return invoke<void>("plugin:sessions|remove", { id })
}

/** The Claude CLI's own sessions in the repo's clone, newest first; empty unless a chat there runs in code mode. */
export async function listCliSessions(repo: string): Promise<CliSession[]> {
  if (!isTauri() || !repo) return []
  return invoke<CliSession[]>("plugin:chat|cli_sessions", { repo })
}
