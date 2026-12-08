// front — the TS face of rust.rs (Tauri IPC). Not server actions. Haiku is called through the app's own Rust command: it
// redacts, posts with the machine token and answers `{ ok: false, reason }` for anything that goes wrong, so nothing here can
// fail a send. The other reader is the 2B on this computer (ondevice/actions.ts); `currentFront` picks from the setting.
// Outside the app every call says `offline`.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { local, localStatus } from "../ondevice/actions"
import { packInfo } from "../pack/actions"
import { loadSettings } from "../settings/actions"
import { chooseSource, localState } from "./choice"
import { fail, sane } from "./reply"
import type { FrontAsk, FrontReply, FrontSource } from "./types"

/** One job through the front layer. Never rejects. */
export async function frontCall(ask: FrontAsk): Promise<FrontReply> {
  if (!isTauri()) return fail("offline")
  try {
    return sane(await invoke<unknown>("plugin:front|front_call", { op: ask.op, text: ask.text, dept: ask.dept ?? null, repo: ask.repo ?? null }))
  } catch {
    return fail("error")
  }
}

/** Claude Haiku on kun's server. */
export const haiku: FrontSource = { name: "haiku", call: frontCall }

/**
 * Who reads this send's first message, from what Settings says now: Haiku (with the 2B behind it when Haiku is not connected), this
 * computer, both, or nobody (null). The 2B's state is read unless the person chose off. A setting that cannot be read is Haiku, as the Rust side also reads it.
 */
export async function currentFront(): Promise<FrontSource | null> {
  try {
    const mode = (await loadSettings())?.front ?? "haiku"
    // Haiku mode reads it too, for the 2B's fallback; localStatus never rejects, and a failed read is "not installed".
    const status = mode === "off" ? null : await localStatus()
    return chooseSource(mode, haiku, local, localState(status))
  } catch {
    return haiku
  }
}

/** Whether a chat in this department may be offered the split card: only a department whose data is `own` (a plan becomes public issues). */
export async function splitAllowed(dept: string): Promise<boolean> {
  try {
    return (await packInfo(dept))?.data === "own"
  } catch {
    return false
  }
}
