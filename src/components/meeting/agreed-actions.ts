// meeting — the agreed tasks' IPC (rust: agreed_actions.rs). Outside the app there is nothing to file.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Filed } from "../ending/types"
import type { AgreedPlan, AgreedTask, Joined, JoinTask } from "./types"

/** How many tasks of a note's text have no issue yet. */
export async function agreedOpen(body: string): Promise<number> {
  if (!isTauri()) return 0
  return invoke<number>("plugin:meeting|agreed_open", { body })
}

/** Those tasks with where Claude would file each. Nothing is filed. Rejects with a string. */
export const agreedPlan = (body: string): Promise<AgreedPlan> => invoke<AgreedPlan>("plugin:meeting|agreed_plan", { body })

/** Opens the issue of one approved task. Rejects with a string. */
export const agreedFile = (task: AgreedTask, note: string, byHand: boolean): Promise<Filed> => invoke<Filed>("plugin:meeting|agreed_file", { task, note, byHand })

/** The note's text with the issue's address after the task's line; null when the line is gone. */
export const agreedMark = (existing: string, line: string, url: string): Promise<string | null> => invoke<string | null>("plugin:meeting|agreed_mark", { existing, line, url })

/** Puts filed tasks into the running sprint of their sub-departments. Rejects with a string. */
export const agreedJoin = (tasks: JoinTask[], byHand: boolean): Promise<Joined> => invoke<Joined>("plugin:meeting|agreed_join", { tasks, byHand })
