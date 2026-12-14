// sales — the pure half of the outreach line and its chats: which changes need a yes, what a typed cap may be, and how a chat row reads.
// The line's own answers come from Rust already rebuilt field by field (line.rs); nothing here touches the network.
import type { ChatRow, LinePair, LineState } from "./types.ts"

/** The most a daily cap can be set to (kun and Rust refuse more). */
export const MAX_CAP = 500

/** One thing the person asks of the line. */
export type LineChange = { action: "pause" } | { action: "resume" } | { action: "stopWave"; wave: string } | { action: "startWave"; wave: string } | { action: "setCap"; cap: number }

/** Whether the change lets the line send more than it did: only those need a yes first (Rust's `LineAction::sends_more`). */
export const sendsMore = (c: LineChange): boolean => c.action === "resume" || c.action === "startWave" || c.action === "setCap"

/** A cap as typed: whole digits from 0 to MAX_CAP, else null (nothing is sent). */
export function parseCap(text: string): number | null {
  const s = text.trim()
  if (!/^\d{1,3}$/.test(s)) return null
  const n = Number(s)
  return n <= MAX_CAP ? n : null
}

/** The pause button's change: a running line pauses, a paused one resumes. */
export const toggleOf = (line: LineState): LineChange => (line.paused ? { action: "resume" } : { action: "pause" })

/** Whether a wave is one the line has stopped. */
export const isStopped = (line: LineState | null, wave: string): boolean => !!line && line.stoppedWaves.includes(wave)

/** The stop or start of one wave, from where it is now. */
export const waveChange = (line: LineState | null, wave: string): LineChange => (isStopped(line, wave) ? { action: "startWave", wave } : { action: "stopWave", wave })

/** "22:00 – 07:00", or empty when the line names no quiet hours. */
export const quietText = (line: LineState): string => (line.quietStart && line.quietEnd ? `${line.quietStart} – ${line.quietEnd}` : "")

/** Whether a person can take this chat over: the agent has it, and the school has not opted out. */
export const canTakeOver = (c: ChatRow): boolean => c.mode === "agent" && !c.optedOut
/** Whether a person can give this chat back to the agent. */
export const canGiveBack = (c: ChatRow): boolean => c.mode === "human" && !c.optedOut
/** The line wrote the chat's `lastFrom` as `in` when the school spoke last. */
const schoolSpokeLast = (c: ChatRow): boolean => c.lastFrom === "in"
/** The chat is waiting for a person: the agent handed it off, or a person has it and the school spoke last. */
export const waitsForPerson = (c: ChatRow): boolean => !c.optedOut && (c.stage === "handoff" || (c.mode === "human" && schoolSpokeLast(c)))

/** Chats waiting for a person or with the school's last word first, then the rest; the newest first inside each; ties keep the line's own order. */
export function sortChats(rows: ChatRow[]): ChatRow[] {
  const at = (c: ChatRow) => (Date.parse(c.lastAt) || 0)
  const rank = (c: ChatRow) => (c.optedOut ? 2 : waitsForPerson(c) || schoolSpokeLast(c) ? 0 : 1)
  return rows
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c) - rank(b.c) || at(b.c) - at(a.c) || a.i - b.i)
    .map((x) => x.c)
}

/** Which side a message is on: the school's (`in`) or ours (`out`); anything else reads as ours. */
export const fromSchool = (direction: string): boolean => direction === "in" || direction === "inbound"

/** Linking: `linked` once the bridge is open; `waiting` while a code or QR is on screen (read the state again soon); else `idle`. */
export const pairStep = (p: LinePair): "linked" | "waiting" | "idle" => (p.state === "open" ? "linked" : p.code || p.qr ? "waiting" : "idle")

/** A later read of the state has no code or QR of its own: keep the ones on screen until the number is linked. */
export const mergePair = (shown: LinePair | null, next: LinePair): LinePair =>
  next.state === "open" || next.code || next.qr || !shown ? next : { ...next, code: shown.code, qr: shown.qr }

/** "ABCD1234" as the phone shows it: "ABCD-1234". */
export const codeText = (code: string): string => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code)
