// chat — a reopened conversation: its saved turns as messages. Pure: node --test src/components/chat/parts.test.ts
import { parseTurn } from "./block-pure.ts"
import { stripDoMarkers } from "./do-pure.ts"
import type { Message } from "./message.ts"
import { type Part, finishParts, foldPart } from "./parts-pure.ts"
import type { PastTurn } from "./types.ts"

const clean = (text: string) => parseTurn(stripDoMarkers(text)).prose

/**
 * The saved turns as the chat draws them. They are marked as lines no run of this window wrote (`local`, `command`), so
 * they are never retried, never handed to another agent (the old chat may have held private work), and the next message
 * starts this window's first run as before.
 */
export function pastMessages(turns: readonly PastTurn[]): Message[] {
  const mark = { tools: [], live: null, local: true, front: "answer", command: true } as const
  return turns.flatMap((t): Message[] => {
    let parts: readonly Part[] = []
    for (const e of t.events) parts = foldPart(parts, e)
    // A call with no answer on file: the run was stopped there.
    const all = finishParts(foldPart(parts, { kind: "done", session: null, ok: false, result: null }), clean)
    const text = all.flatMap((p) => (p.kind === "text" ? [p.text] : [])).join("\n\n")
    const user: Message = { ...mark, tools: [], role: "user", text: t.user }
    return all.length ? [user, { ...mark, tools: [], role: "assistant", text, parts: all }] : [user]
  })
}
