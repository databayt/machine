// front — the TS face of rust.rs (Tauri IPC). Not server actions. The one source today is Haiku, through the app's
// own Rust command: it redacts, posts with the machine token and answers `{ ok: false, reason }` for anything that goes
// wrong, so nothing here can fail a send. Outside the app every call says `offline`.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { packInfo } from "../pack/actions"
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

/** Claude Haiku on kun's server. Part 2 adds a local model as another `FrontSource` beside this one. */
export const haiku: FrontSource = { name: "haiku", call: frontCall }

/** Whether a chat in this department may be offered the split card: only a department whose data is `own` (a plan becomes public issues). */
export async function splitAllowed(dept: string): Promise<boolean> {
  try {
    return (await packInfo(dept))?.data === "own"
  } catch {
    return false
  }
}
