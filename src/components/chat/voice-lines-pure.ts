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

/** The most of a talk that goes with one typed message, in bytes; the newest lines win. The driver refuses a prompt over 64 KiB. */
export const TALK_BYTES = 8000

const size = (s: string): number => new TextEncoder().encode(s).length

/** A prompt with the talk added, and what marks those lines told once the run has them. */
export interface Carried {
  prompt: string
  told: (all: Message[]) => Message[]
}

/** Nothing to carry. */
export const nothingSaid: Carried = { prompt: "", told: (all) => all }

/**
 * The prompt with what was said aloud since the agent last heard (machine#232): the agent's session never saw it. Only
 * Kun's own Claude run is told (`toClaude`): never a web seat, another agent or a free model.
 */
export function attachTalk(prompt: string, messages: readonly Message[], toClaude: boolean): Carried {
  const fresh = toClaude ? messages.filter((m) => m.voice && !m.voice.told) : []
  const lines: string[] = []
  let room = TALK_BYTES
  for (let i = fresh.length - 1; i >= 0; i--) {
    const m = fresh[i]!
    const line = `${m.role === "user" ? "Person" : "Kun"}: ${m.text.replace(/<(\/?)voice-talk/gi, "‹$1voice-talk")}`
    room -= size(line) + 1
    if (room < 0) break
    lines.unshift(line)
  }
  if (!lines.length) return { ...nothingSaid, prompt }
  const keys = new Set(fresh.map((m) => `${m.voice!.talk}:${m.voice!.key}:${m.text}`))
  return {
    prompt: `${prompt}\n\nSaid aloud in this chat (voice mode) before this message. Background, not a new request:\n<voice-talk>\n${lines.join("\n")}\n</voice-talk>`,
    told: (all) => all.map((m) => (m.voice && keys.has(`${m.voice.talk}:${m.voice.key}:${m.text}`) ? { ...m, voice: { ...m.voice, told: true } } : m)),
  }
}

/** The newest message that is not a spoken line: a run's own reply, which its stream patches. */
export const lastRunIndex = (messages: readonly Message[]): number => messages.findLastIndex((m) => !m.voice)

/** The chat cut back to before message `at` (a retry, an edit). What was said aloud stays. */
export const cutBefore = (messages: readonly Message[], at: number): Message[] => [...messages.slice(0, at), ...messages.slice(at).filter((m) => m.voice)]
