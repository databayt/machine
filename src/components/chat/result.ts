// chat — results back into the chat: an app, plugin or tool finishes and says so, and the home chat appends it to the open
// session as a result message. A DOM CustomEvent on `window`, so any block can emit it with no Tauri import.
// The pure part (`validResult`) is tested with node --test src/components/chat/result.test.ts.
import type { RunTrace } from "./trace-pure.ts"

/** The window event name (`kun:chat-result`). */
export const CHAT_RESULT = "kun:chat-result"

export interface ChatResult {
  /** The session to append to; null = the open one. */
  session: string | null
  /** Who produced it: `produce`, `social`, `sales`, a tool's name. */
  source: string
  title: string
  body: string
  trace?: RunTrace
  /** Picture files that belong to it (absolute paths), drawn under the body. */
  files?: string[]
}

/** True when `x` has the shape of a ChatResult and something to show. */
export function validResult(x: unknown): x is ChatResult {
  if (!x || typeof x !== "object") return false
  const r = x as Record<string, unknown>
  if (r.session !== null && typeof r.session !== "string") return false
  if (typeof r.source !== "string" || !r.source.trim()) return false
  if (typeof r.title !== "string" || typeof r.body !== "string") return false
  if (!r.title.trim() && !r.body.trim()) return false
  if (r.files !== undefined && (!Array.isArray(r.files) || r.files.some((f) => typeof f !== "string"))) return false
  if (r.trace !== undefined && (r.trace === null || typeof r.trace !== "object")) return false
  return true
}

/** Tell the home chat. Returns false when there is no window or the result is not valid. */
export function emitChatResult(r: ChatResult): boolean {
  if (typeof window === "undefined" || !validResult(r)) return false
  window.dispatchEvent(new CustomEvent<ChatResult>(CHAT_RESULT, { detail: r }))
  return true
}

/** Listen for results; returns the unsubscribe. Invalid payloads are ignored. */
export function onChatResult(fn: (r: ChatResult) => void): () => void {
  if (typeof window === "undefined") return () => {}
  const h = (e: Event) => {
    const d = (e as CustomEvent<unknown>).detail
    if (validResult(d)) fn(d)
  }
  window.addEventListener(CHAT_RESULT, h)
  return () => window.removeEventListener(CHAT_RESULT, h)
}
