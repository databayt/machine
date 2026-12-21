// sales — the TS face of the Queue's lane facts. IPC to the local Rust plugin; null outside the app or when it cannot be read.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { LaneRow } from "./types"

/** Every outreach lane with what it waits for, who sends it, its last progress and next step. */
export async function salesLanes(): Promise<LaneRow[] | null> {
  if (!isTauri()) return null
  try {
    return await invoke<LaneRow[]>("plugin:sales|sales_lanes")
  } catch {
    return null
  }
}
