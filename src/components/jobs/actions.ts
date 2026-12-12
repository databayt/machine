// jobs — the TS face of mod.rs (IPC to the local Rust plugin). Null outside the machine app; actions reject with one readable line.
// The page names a key and a verb and nothing else: Rust re-checks the key against a fresh list and the row's own actions.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Job, JobList } from "./types"

export type { Job, JobList }

const P = "plugin:jobs|"

/** Every scheduled job; null outside the app or when the call itself failed. */
export async function jobsList(): Promise<JobList | null> {
  if (!isTauri()) return null
  try {
    return await invoke<JobList>(`${P}jobs_list`)
  } catch {
    return null
  }
}

/** Grants or renews (true) or ends (false) the lease that keeps `jobs://live` flowing; no payload. */
export async function jobsWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>(`${P}jobs_watch`, { on })
}

export const jobsRun = (key: string) => invoke<void>(`${P}jobs_run`, { key })
export const jobsPause = (key: string) => invoke<void>(`${P}jobs_pause`, { key })
export const jobsResume = (key: string) => invoke<void>(`${P}jobs_resume`, { key })

/** Moves a launchd job to a new daily time (`HH:MM`); Rust re-checks the key, the platform and the time. */
export const jobsReschedule = (key: string, time: string) => invoke<void>(`${P}jobs_reschedule`, { key, time })

/** Sets how a job is scheduled: `auto`, `time` (value `HH:MM`) or `interval` (value = hours, 1 to 24); Rust re-checks all of it. */
export const jobsSetMode = (key: string, mode: "auto" | "time" | "interval", value?: string) => invoke<void>(`${P}jobs_set_mode`, { key, mode, value: value ?? null })

/** The last lines of a job's log, as plain text. */
export const jobsLog = (key: string, lines = 80) => invoke<string>(`${P}jobs_log`, { key, lines })

/** Opens a databayt GitHub link in the browser. */
export const jobsOpenIssue = (url: string) => invoke<void>(`${P}jobs_open_issue`, { url })
