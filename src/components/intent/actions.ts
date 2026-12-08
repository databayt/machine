// intent — the TS face of intent/rust.rs (IPC to the local Rust plugin). Not server actions.
// Outside the machine app, and when Rust refuses, `read` and `options` answer null and []: the caller falls back to the plain text.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { IntentOption, IntentOptionsRequest, IntentQuestions, IntentQuestionsRequest, IntentReading, IntentRequest } from "./types.ts"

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

/**
 * The questions for the missing details of a request composed from taps, from Rust (no model). Null outside the app and when Rust
 * refuses: "cannot say", which is not the same as `{ ready: false }` (the formula is unknown) or `{ ready: true }`. Never throws.
 */
export async function intentQuestions(request: IntentQuestionsRequest): Promise<IntentQuestions | null> {
  if (!isTauri()) return null
  try {
    return await invoke<IntentQuestions>("plugin:intent|questions", { request })
  } catch {
    return null
  }
}
