// spell — the TS face of mod.rs. One word in, one fix (or null) out. Not server actions.
// Never throws: outside the app, or when the command fails, the answer is null and the word stays as typed.
import { invoke, isTauri } from "@tauri-apps/api/core"

/** The fix for one finished word in the first letter's case, or null (unsure, unknown, not English, outside the app). */
export async function spellFix(word: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    return (await invoke<string | null>("plugin:spell|spell_fix", { word })) ?? null
  } catch {
    return null
  }
}

/** Every ordinary English word the app knows; empty outside the app. The typing fixer never changes one of these. */
export async function realWords(): Promise<string[]> {
  if (!isTauri()) return []
  try {
    return (await invoke<string>("plugin:spell|words")).split("\n").filter(Boolean)
  } catch {
    return []
  }
}
