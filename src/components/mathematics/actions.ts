// mathematics — the TS face of mod.rs (IPC to the local Rust plugin).
import { invoke, isTauri } from "@tauri-apps/api/core"

import { parseContributions, type Contributions } from "./pure"

export type Read = { ok: true; data: Contributions } | { ok: false; error: "no-gh" | "not-signed-in" | "failed" }

/** One year of the signed-in person's GitHub contributions. Outside the machine app it is the sign-in hint, never fake data. */
export async function contributions(year: number): Promise<Read> {
  if (!isTauri()) return { ok: false, error: "not-signed-in" }
  try {
    const data = parseContributions(await invoke<unknown>("plugin:mathematics|contributions", { year }))
    return data ? { ok: true, data } : { ok: false, error: "failed" }
  } catch (e) {
    const code = String(e)
    return { ok: false, error: code === "no-gh" || code === "not-signed-in" ? code : "failed" }
  }
}
