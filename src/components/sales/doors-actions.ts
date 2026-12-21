// sales — the TS face of the door screen. IPC to the local Rust plugin (which asks kun); reads reject with the reason, so the view can say it.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { DoorsState } from "./types"

/** The door report for the last `weeks` weeks (default 8). `ready: false` means the route or ledger is not there yet; null outside the app. */
export async function salesDoors(weeks?: number): Promise<DoorsState | null> {
  if (!isTauri()) return null
  return invoke<DoorsState>("plugin:sales|sales_doors", { weeks: weeks ?? null })
}

/** Marks one lead answered by this profile's login; rejects with the reason. */
export function salesDoorAnswer(id: string): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_door_answer", { id, stage: null })
}
