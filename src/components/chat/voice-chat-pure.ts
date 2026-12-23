// chat — the messages on screen, as a live voice conversation may be told them (machine#223).
// Pure: no React, no IPC (node --test src/components/chat/voice-chat.test.ts).
import type { Message } from "./message.ts"
import { answerPrivate, hasCrm } from "./private-pure.ts"

export interface VoiceChatLine {
  role: "user" | "assistant"
  text: string
}

/** The most messages that leave the chat, and the longest one. Rust caps again (6 and 600). */
export const VOICE_CHAT_MAX = 12
export const VOICE_CHAT_CHARS = 2000

/**
 * The last messages of the chat, oldest first, `role` and `text` only; null when the chat is private (nothing may go).
 * A message still streaming, failed, or with no words is left out.
 *
 * Private is the chat's own flag, and also any message on screen that carries a CRM record in its references: the
 * flag is set when the person sends one, but a chat can be loaded with its messages and no flag (a resumed one), and
 * this guard must not depend on every loader remembering it.
 */
export function voiceChat(messages: readonly Message[], isPrivate: boolean): VoiceChatLine[] | null {
  if (answerPrivate(isPrivate, messages.some((m) => hasCrm(m.text)))) return null
  const out: VoiceChatLine[] = []
  for (const m of messages) {
    // Lines of a voice conversation are left out: every opening starts fresh (machine#230).
    if (m.streaming || m.error || m.voice) continue
    const text = m.text.trim()
    if (!text) continue
    out.push({ role: m.role, text: text.slice(0, VOICE_CHAT_CHARS) })
  }
  return out.slice(-VOICE_CHAT_MAX)
}
