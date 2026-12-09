// mathematics — the TS face of mod.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Contributions, Grid } from "./types"

export type Read = { ok: true; data: Contributions } | { ok: false; error: "no-gh" | "not-signed-in" | "failed" }

/** One year of the signed-in person's GitHub contributions. Outside the machine app it is the sign-in hint, never fake data. */
export async function contributions(year: number): Promise<Read> {
  if (!isTauri()) return { ok: false, error: "not-signed-in" }
  try {
    return { ok: true, data: await invoke<Contributions>("plugin:mathematics|contributions", { year }) }
  } catch (e) {
    const code = String(e)
    return { ok: false, error: code === "no-gh" || code === "not-signed-in" ? code : "failed" }
  }
}

/** The year's grid with no counts: drawn while GitHub answers, and when it cannot. Null outside the machine app. */
export async function blankGrid(year: number): Promise<Grid | null> {
  if (!isTauri()) return null
  return invoke<Grid>("plugin:mathematics|blank_grid", { year }).catch(() => null)
}
