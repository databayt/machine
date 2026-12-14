// delivery — the TS face of mod.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { DeliveryView } from "./types"

/** Every repo's `main` and delivery numbers, ordered by Rust; null outside the machine app and on any failure (a 404 included: kun may not serve it yet). */
export async function deliveryReport(): Promise<DeliveryView | null> {
  if (!isTauri()) return null
  try {
    return await invoke<DeliveryView>("plugin:delivery|report")
  } catch {
    return null
  }
}
