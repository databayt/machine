// chat — the words of a voice conversation, written into the chat as they are said (machine#232).
// Pure: no React, no IPC (node --test src/components/chat/voice-lines.test.ts).
import type { Message } from "./message.ts"

export interface TalkLine {
  who: "you" | "kun"
  text: string
  turn?: number
}

/**
 * The chat with one talk's lines brought up to date. A line is known by its turn and speaker: a new one joins at the end,
 * a changed one changes where it stands, and one that is gone (a sentence joined to the next, a reply nobody heard)
 * leaves. The same array comes back when nothing changed.
 */
export function mergeTalk(messages: Message[], talk: string, lines: readonly TalkLine[]): Message[] {
  const want = new Map<string, string>()
  for (const l of lines) if (l.text.trim()) want.set(`${l.turn}:${l.who}`, l.text.trim())
  let changed = false
  const out: Message[] = []
  for (const m of messages) {
    if (m.voice?.talk !== talk) {
      out.push(m)
      continue
    }
    const text = want.get(m.voice.key)
    want.delete(m.voice.key)
    if (text !== m.text) changed = true
    if (text !== undefined) out.push(text === m.text ? m : { ...m, text })
  }
  for (const [key, text] of want) {
    changed = true
    // `local` and `command`: no model run of this chat wrote it, so it is never retried and the next message stays the first.
    out.push({ role: key.endsWith(":you") ? "user" : "assistant", text, tools: [], live: null, local: true, front: "answer", command: true, voice: { talk, key } })
  }
  return changed ? out : messages
}

/** The newest message that is not a spoken line: a run's own reply, which its stream patches. */
export const lastRunIndex = (messages: readonly Message[]): number => messages.findLastIndex((m) => !m.voice)

/** The chat cut back to before message `at` (a retry, an edit). What was said aloud stays. */
export const cutBefore = (messages: readonly Message[], at: number): Message[] => [...messages.slice(0, at), ...messages.slice(at).filter((m) => m.voice)]
