// permit — the TS face of mod.rs (IPC to the local Rust plugin). Empty outside the machine app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Answer, Ask } from "./types"

/** The questions still waiting for a person. */
export async function openAsks(): Promise<Ask[]> {
  if (!isTauri()) return []
  return invoke<Ask[]>("plugin:permit|permit_open").catch(() => [])
}

/** The person's answer. False when the question is no longer open. */
export async function answer(id: string, value: Answer): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>("plugin:permit|permit_answer", { id, answer: value })
}
