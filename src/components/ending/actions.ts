// ending — the TS face of mod.rs (Tauri IPC). Outside the app a run leaves nothing to show.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Draft, Ending, Filed } from "./types"

/** How a run ended; null when it left nothing behind, or outside the app. */
export async function endingClose(job: string): Promise<Ending | null> {
  if (!isTauri()) return null
  try {
    return await invoke<Ending | null>("plugin:ending|ending_close", { job })
  } catch {
    return null
  }
}

/** What filing open item `index` would send. Nothing is sent. Rejects with the reason. */
export const endingDraft = (job: string, index: number): Promise<Draft> => invoke<Draft>("plugin:ending|ending_draft", { job, index })

/** Opens the issue. Rejects with the reason. */
export const endingFile = (job: string, index: number, title: string, repo: string, owner: string): Promise<Filed> =>
  invoke<Filed>("plugin:ending|ending_file", { job, index, title, repo, owner })
