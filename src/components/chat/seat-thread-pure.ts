// chat — one ChatGPT (or other seat) conversation per home chat: its id, the saved threads Rust keeps, and how they show.
// Pure: no React, no IPC (node --test src/components/chat/seat-route.test.ts).
import type { Message } from "./message.ts"

/** What `seat_threads` lists, newest first. Local until the generated type exists. */
export interface SeatThreadSummary {
  id: string
  seat: string
  title: string
  /** Milliseconds since the epoch. */
  updated: number
  turns: number
}

export interface SeatThreadTurn {
  role: "user" | "assistant"
  text: string
  at: number
}

/** What `seat_thread` answers. `url` is the seat page the conversation lives on. */
export interface SeatThread {
  id: string
  seat: string
  url: string | null
  title: string
  updated: number
  turns: SeatThreadTurn[]
}

/** What Rust takes as a thread id. */
export const THREAD_ID = /^[A-Za-z0-9_-]{1,80}$/
export const validThread = (id: unknown): id is string => typeof id === "string" && THREAD_ID.test(id)

// The open home chat's thread, in module memory (one home chat is open at a time, like the one-chat target pick).
let current: string | null = null

/** The thread of this chat: made at its first seat send, then the same for every message after it. */
export function chatThread(): string {
  if (!current) current = crypto.randomUUID()
  return current
}
export const peekThread = (): string | null => current
export function setThread(id: string | null): void {
  current = id && validThread(id) ? id : null
}
/** A new chat is a new conversation on the seat. */
export const resetThread = (): void => {
  current = null
}

const NAMES: Record<string, string> = { chatgpt: "ChatGPT", deepseek: "DeepSeek", glm: "GLM", gemini: "Gemini", perplexity: "Perplexity", grok: "Grok" }
export const seatLabel = (seat: string): string => NAMES[seat] ?? (seat ? seat[0]!.toUpperCase() + seat.slice(1) : seat)

/** A saved thread's turns as the chat view's messages. */
export function turnsToMessages(turns: readonly SeatThreadTurn[]): Message[] {
  return turns
    .filter((t) => t.text.trim())
    .map((t) => ({ role: t.role, text: t.text, tools: [], live: null }) as Message)
}

/** The last thing the seat said, or "". */
export function lastAnswer(turns: readonly SeatThreadTurn[]): string {
  for (let i = turns.length - 1; i >= 0; i--) if (turns[i]!.role === "assistant" && turns[i]!.text.trim()) return turns[i]!.text.trim()
  return ""
}

/** The file Claude Code starts from: the seat's last answer first (the prompt), then the whole conversation. */
export function buildContext(turns: readonly SeatThreadTurn[], seatName: string, transcript: string): string {
  const prompt = lastAnswer(turns)
  return `Prompt (${seatName}'s last answer):\n\n${prompt}\n\n---\nWhole conversation with ${seatName}:\n\n${transcript}`
}

/** The Sessions row id of a seat thread, and back. A thread id never holds a colon. */
export const seatRowId = (r: Pick<SeatThreadSummary, "seat" | "id">): string => `seat:${r.seat}:${r.id}`
export const isSeatRow = (id: string): boolean => id.startsWith("seat:")
export function parseSeatRow(id: string): { seat: string; thread: string } | null {
  const [tag, seat, thread] = id.split(":")
  return tag === "seat" && seat && validThread(thread) ? { seat, thread } : null
}

/** The home address that reopens a saved seat thread. */
export const seatHref = (lang: string, r: Pick<SeatThreadSummary, "seat" | "id">): string => `/${lang}/?seat=${encodeURIComponent(r.seat)}&thread=${encodeURIComponent(r.id)}`
