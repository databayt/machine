import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Board } from "./types"

export type Verb = "make" | "batch" | "undo" | "post" | "run" | "pause" | "resume"

/** Photos, today's posts and the Mkan jobs; null in a browser, which has no IPC. */
export async function loadBoard(): Promise<Board | null> {
  if (!isTauri()) return null
  return invoke<Board>("plugin:homes|homes_list")
}

export const act = (verb: Verb, target?: string): Promise<void> => invoke("plugin:homes|homes_act", { verb, target: target ?? null })
