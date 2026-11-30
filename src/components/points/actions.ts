// points — the TS face of rust.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

/** The ledger's summary (sprint, month, all time); null outside the machine app and on any failure. */
export async function pointsSummary(): Promise<unknown> {
  if (!isTauri()) return null
  try {
    return await invoke<unknown>("plugin:points|points_summary")
  } catch {
    return null
  }
}
