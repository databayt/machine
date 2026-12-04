// door — the TS face of rust.rs. The door itself runs in Rust from app start; this only reads its state.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { DoorStatus } from "./types"

export type { DoorStatus }

/** Whether the spool door is open (fresh heartbeat) and how many requests wait or run; null outside the app. */
export async function doorStatus(): Promise<DoorStatus | null> {
  if (!isTauri()) return null
  return invoke<DoorStatus>("plugin:door|door_status")
}
