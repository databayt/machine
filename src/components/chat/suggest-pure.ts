// chat — the grey next message after a reply: what the small model reads, and which of its answers may show.
// Pure: no React, no IPC (node --test src/components/chat/suggest.test.ts).
import { splitReferences } from "./attach.ts"
import type { Message } from "./message.ts"
import { isSpecFormula } from "../pack/formula-id.ts"
import { readable } from "./private-pure.ts"

/** How many turns it reads, and how much of each. The end of a reply holds the offer or the question, so the end is kept. */
const TURNS = 8
const PERSON_CHARS = 500
const LAST_REPLY_CHARS = 2000
const OLD_REPLY_CHARS = 400
const USUAL = 8
const MAX_CHARS = 100
const MAX_WORDS = 16

const flat = (s: string): string => s.replace(/[<>]/g, " ").trim()
const head = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}…` : s)
const tail = (s: string, n: number): string => (s.length > n ? `…${s.slice(-n)}` : s)

/** The person's own words in a turn: no references block, no CRM row, and the sentence of a composed request in place of its full prompt. */
export function wordsOf(m: Message): string {
  if (m.card) return m.card.sentence.trim()
  const text = readable(m.text).text
  return (splitReferences(text)?.body ?? text).trim()
}

/** Whether the turn that just ended may be followed by a suggestion: a real, finished answer with nothing else asking for the person. */
export function suggestable(m: Message | undefined): boolean {
  return !!m && m.role === "assistant" && !!m.text.trim() && !m.streaming && !m.error && !m.local && !m.command && !m.result && !m.stage && !m.asked && !m.spec && m.front !== "split" && !isSpecFormula(m.formula)
}

/** What the model reads: the last turns, the reply's tools, whether it only planned, and what this person often sends here. */
export function conversationOf(messages: readonly Message[], usual: readonly string[] = []): string {
  const turns = messages.filter((m) => !m.local && !m.command && !m.result && !m.error && m.text.trim()).slice(-TURNS)
  const last = turns.at(-1)
  const lines = turns.map((m) =>
    m.role === "user" ? `<person>${head(flat(wordsOf(m)), PERSON_CHARS)}</person>` : `<agent>${tail(flat(m.text), m === last ? LAST_REPLY_CHARS : OLD_REPLY_CHARS)}</agent>`,
  )
  const tools = [...new Set(last?.tools ?? [])].slice(0, 10)
  if (tools.length) lines.push(`<tools-used-in-the-last-reply>${flat(tools.join(", "))}</tools-used-in-the-last-reply>`)
  if (last?.plan) lines.push("<note>The last reply is a plan; nothing was changed. A button already accepts it, so do not suggest accepting it.</note>")
  const often = [...new Set(usual.map((u) => head(flat(u), 100)).filter(Boolean))].slice(0, USUAL)
  if (often.length) lines.push(`<this-person-often-sends>${often.join(" | ")}</this-person-often-sends>`)
  return lines.join("\n")
}

const same = (s: string): string => s.toLowerCase().replace(/[\s.,!?؟،"'`]+/g, " ").trim()
/** The agent speaking, thanks, or the model talking about its task. */
const NOT_THEIRS = /^(none\b|let me\b|i'll\b|i will\b|i've\b|here(?:'s| is| are)\b|sure\b[,!]|thanks?\b|thank you\b|great\b|perfect\b|looks good\b|nice\b|the (?:person|user)\b|next message\b|شكرا|شكراً|ممتاز|رائع|سأقوم|دعني)/i

/** The model's answer as it may show, or null: one short line in the person's voice that does not repeat what they just said. */
export function cleanSuggestion(raw: string | null, messages: readonly Message[]): string | null {
  if (!raw) return null
  const out = raw.trim().replace(/^["'“«`]+|["'”»`]+$/g, "").replace(/(?<!\.)[.。]$/, "").trim()
  if (!out || /[\n\r<>]/.test(out) || out.length > MAX_CHARS || out.split(/\s+/).length > MAX_WORDS) return null
  // A slash would open a menu or run a command the person never chose.
  if (NOT_THEIRS.test(out) || /^[/@]/.test(out) || /\*\*|^#|^- /.test(out)) return null
  const lastUser = messages.findLast((m) => m.role === "user" && !m.local)
  if (lastUser && same(wordsOf(lastUser)) === same(out)) return null
  return out
}

/** What is left of the suggestion after the typed text: all of it for an empty box, null once the person writes something else. */
export function restOf(suggestion: string | null | undefined, typed: string): string | null {
  if (!suggestion) return null
  if (!typed) return suggestion
  if (typed.length >= suggestion.length || !suggestion.toLowerCase().startsWith(typed.toLowerCase())) return null
  return suggestion.slice(typed.length)
}

/** Tab takes it, and so does the arrow that points the way its text runs: right for English, left for Arabic. */
export const takesSuggestion = (key: string, arabic: boolean): boolean => key === "Tab" || key === (arabic ? "ArrowLeft" : "ArrowRight")

/** After five in a row that were not used, only every third reply is asked about; one that is used brings them all back. */
export const askNow = (unused: number): boolean => unused < 5 || unused % 3 === 2
