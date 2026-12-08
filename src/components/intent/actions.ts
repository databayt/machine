// intent — the TS face of intent/rust.rs (IPC to the local Rust plugin). Not server actions.
// Outside the machine app, and when Rust refuses, `read` and `options` answer null and []: the caller falls back to the plain text.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { IntentOption, IntentOptionsRequest, IntentReading, IntentRequest } from "./types.ts"

export { requestOf } from "./pure.ts"

/**
 * The gate, the task and what to ask next for a text, read by Rust. Throws when Rust refuses (a text over its limit) or
 * outside the app: `prepare` catches it and sends the plain text.
 */
export async function intentRead(request: IntentRequest): Promise<IntentReading> {
  if (!isTauri()) throw new Error("not in the app")
  return invoke<IntentReading>("plugin:intent|read", { request })
}

/** Up to three options for one slot. Empty outside the app, on a refusal, and while the source is still warming. Never throws. */
export async function intentOptions(request: IntentOptionsRequest): Promise<IntentOption[]> {
  if (!isTauri()) return []
  try {
    return await invoke<IntentOption[]>("plugin:intent|options", { request })
  } catch {
    return []
  }
}
