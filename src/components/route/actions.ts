// route — the TS face of rust.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { RoutePreview } from "./types"

/**
 * What kun's router says about the text: skill, agent, lane, data class and the exact route line.
 * Null outside the machine app, when nothing routes, and on any failure (an older kun has no such mode).
 */
export async function routePreview(text: string, department: string, repo: string | null): Promise<RoutePreview | null> {
  if (!isTauri()) return null
  try {
    return await invoke<RoutePreview | null>("plugin:route|route_preview", { text, department, repo })
  } catch {
    return null
  }
}
