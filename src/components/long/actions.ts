// long — the TS face of mod.rs (IPC to the local Rust plugin). Null or empty outside the machine app. The page
// names a task id or a run number and nothing else: the goal, the parent and the private flag are Rust's.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { LongList, LongRun, LongStarted, LongStep } from "./types"

export type { LongList, LongRun, LongStarted, LongStep }

const P = "plugin:long|"

/** The open long runs; null outside the app or when the call itself failed (read as: offer nothing). */
export async function longStatus(): Promise<LongList | null> {
  if (!isTauri()) return null
  try {
    return await invoke<LongList>(`${P}long_status`)
  } catch {
    return null
  }
}

/** Files a child issue for the task and starts its run on this computer. Rejects with one readable line. */
export async function longStart(taskId: string): Promise<LongStarted> {
  return invoke<LongStarted>(`${P}long_start`, { taskId })
}

/** A goal typed in the chat, after the person's yes. The private flag and the agent are decided in Rust. */
export async function longStartGoal(ask: { goal: string; repo: string; department: string; pay: "free" | "paid" | null }): Promise<LongStarted> {
  return invoke<LongStarted>(`${P}long_start_goal`, ask)
}

/** Pauses the run after its current step. */
export async function longStop(n: number): Promise<void> {
  await invoke(`${P}long_stop`, { n })
}

/** Starts a paused run again. */
export async function longResume(n: number): Promise<void> {
  await invoke(`${P}long_resume`, { n })
}

/** The last journal entries of a run, as kun wrote them (an array; empty when there is none). */
export async function longLog(n: number): Promise<unknown[]> {
  if (!isTauri()) return []
  try {
    const rows = await invoke<unknown>(`${P}long_log`, { n })
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}
