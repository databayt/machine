// secret — the TS face of mod.rs (IPC to the local Rust plugin). Empty outside the machine app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Ask } from "./types"

/** The requests still waiting for a person. */
export async function openAsks(): Promise<Ask[]> {
  if (!isTauri()) return []
  try {
    return await invoke<Ask[]>("plugin:secret|secret_open")
  } catch {
    return []
  }
}

/** Saves the value to the Keychain (a string) or declines (null). Rejects with a sentence that never holds the value. */
export function answer(id: string, value: string | null): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:secret|secret_answer", { id, value })
}
