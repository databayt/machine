import { invoke, isTauri } from "@tauri-apps/api/core"

import { type Chapter, type Line, parseChapters, parseLine } from "./pure"

/** Every book, what waits and the loop's state; it throws the script's own reason when it cannot be read. */
export async function loadLine(): Promise<Line | null> {
  if (!isTauri()) return null
  return parseLine(await invoke<unknown>("plugin:textbook|textbook_list"))
}

export type Act = "run" | "first" | "later" | "decide" | "pause" | "resume"
export type Verdict = "retry" | "reviewed" | "same" | "different"
export const act = (action: Act, id?: string, verdict?: Verdict): Promise<void> =>
  invoke("plugin:textbook|textbook_act", { action, id: id ?? null, verdict: verdict ?? null })

/** The free links found for a book's lessons that wait for a person. */
export async function loadMaterials(id: string): Promise<Chapter[]> {
  return parseChapters(await invoke<unknown>("plugin:textbook|textbook_materials", { id }))
}
export const approve = (id: string, chapter: string, drop: string[]): Promise<void> => invoke("plugin:textbook|textbook_approve", { id, chapter, drop })
