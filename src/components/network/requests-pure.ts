// network — the approver's side of requests to Abdout, pure (node --test src/components/network/requests.test.ts):
// which inbox messages are requests to decide, who asks for what, and how one card moves from open to decided.
import type { MachineMessage } from "./types.ts"

export interface RequestCard {
  /** The message, for the key. */
  messageId: string
  /** The request to decide (`body.requestId`, from kun). */
  requestId: string
  who: string
  /** The errand type (`crm.user`); empty when the text did not say. */
  type: string
  workspace: string | null
  text: string
  createdAt: string
}

const TEXT = /^(\S+) asks for (\S+?)(?: \(([^)]+)\))?(?: - |$)/

/** The request messages that can be decided: kind `request` carrying the request's id. An older kun sends no id;
 *  those are left out (nothing to approve), never guessed. Newest first. */
export function requestCards(messages: readonly MachineMessage[]): RequestCard[] {
  return messages
    .filter((m) => m.kind === "request" && !!m.body.requestId && /^[A-Za-z0-9_-]{1,64}$/.test(m.body.requestId))
    .map((m) => {
      const parsed = TEXT.exec(m.body.text)
      return {
        messageId: m.id,
        requestId: m.body.requestId as string,
        who: parsed?.[1] ?? m.from,
        type: parsed?.[2] ?? "",
        workspace: parsed?.[3] ?? null,
        text: m.body.text,
        createdAt: m.createdAt,
      }
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** The request ids still to decide: the ones kept from before plus the unread ones just seen, less those decided.
 *  Read messages come back on every fetch, so only what was first seen unread (or kept) stays open. */
export function openIds(kept: readonly string[], messages: readonly MachineMessage[], decided: readonly string[]): string[] {
  const fresh = requestCards(messages)
    .filter((c) => messages.find((m) => m.id === c.messageId)?.readAt === null)
    .map((c) => c.requestId)
  return [...new Set([...kept, ...fresh])].filter((id) => !decided.includes(id))
}

export type DecidePhase = "open" | "deciding" | "approved" | "declined" | "gone" | "hidden" | "error"

export interface DecideState {
  phase: DecidePhase
  note: string
}

export type DecideEvent =
  | { t: "decide"; decision: "approve" | "decline" }
  | { t: "ok"; decision: "approve" | "decline" }
  | { t: "error"; message: string }

export const decideOpen: DecideState = { phase: "open", note: "" }

/** What a failed decide means, from the Rust error text: a 403 hides the card (only a lead decides), a 409 means
 *  someone already did. */
export function decideFailure(message: string): DecideEvent {
  if (/only a lead|403|forbidden/i.test(message)) return { t: "error", message: "forbidden" }
  if (/409|not_pending/i.test(message)) return { t: "error", message: "gone" }
  return { t: "error", message }
}

/** One card: open -> deciding -> approved | declined; a 403 hides it, a 409 says it was already decided, anything
 *  else shows the message and leaves the buttons to try again. */
export function reduceDecide(state: DecideState, ev: DecideEvent): DecideState {
  switch (ev.t) {
    case "decide":
      return state.phase === "open" || state.phase === "error" ? { phase: "deciding", note: "" } : state
    case "ok":
      return state.phase === "deciding" ? { phase: ev.decision === "approve" ? "approved" : "declined", note: "" } : state
    case "error":
      if (state.phase !== "deciding") return state
      if (ev.message === "forbidden") return { phase: "hidden", note: "" }
      if (ev.message === "gone") return { phase: "gone", note: "" }
      return { phase: "error", note: ev.message }
  }
}
