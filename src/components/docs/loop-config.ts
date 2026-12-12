// docs/loop-config — the TS face of kun's loop config (GET/PUT /api/machine/loops/{social|outreach}/config). The page never holds the machine
// token: every call goes through the app's network edge in Rust, which adds it. The edge reads and writes through one command,
// `plugin:network|loop_config`, with the verb in `method`; a refusal rejects with `{status, message, body}` (isConflict, isForbidden and
// currentOf in loop-switches-pure.ts read it). Outside the app the call rejects and the controls show read-only.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { putBody, readDoc, type LoopConfig, type LoopDoc, type LoopId } from "./loop-switches-pure"

/** The config as kun has it now; null when the answer is not a loop document. Rejects when the call fails or there is no app. */
export async function loopConfigGet(loop: LoopId): Promise<LoopDoc | null> {
  if (!isTauri()) throw new Error("not in the app")
  return readDoc(await invoke<unknown>("plugin:network|loop_config", { loop, method: "GET" }))
}

/** Saves `config` on top of `baseVersion`; the document as it is after. A 409 (the version moved) rejects with the status in its text. */
export async function loopConfigPut(loop: LoopId, baseVersion: number, config: LoopConfig): Promise<LoopDoc | null> {
  if (!isTauri()) throw new Error("not in the app")
  return readDoc(await invoke<unknown>("plugin:network|loop_config", { loop, method: "PUT", body: putBody(baseVersion, config) }))
}
