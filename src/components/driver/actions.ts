// driver — the TS face of rust.rs. Not server actions: in machine these call the
// local Rust plugin over Tauri IPC. In a plain browser they degrade to "not available".
import { invoke, isTauri } from "@tauri-apps/api/core"

import { shared } from "@/lib/once"

import type { DriverKind, DriverModels, DriverStatus } from "./types"

/** Agent CLIs installed on this computer. Empty outside the machine app. */
export async function drivers(): Promise<DriverStatus[]> {
  if (!isTauri()) return []
  return invoke<DriverStatus[]>("plugin:driver|drivers")
}

/** The models and effort levels of one agent, read by Rust (cached an hour there). Null outside the app or when the read fails. */
export async function driverModels(kind: DriverKind): Promise<DriverModels | null> {
  if (!isTauri()) return null
  return shared(`driver:models:${kind}`, 60_000, () => invoke<DriverModels>("plugin:driver|driver_models", { kind })).catch(() => null)
}
