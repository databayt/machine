// terminal — the pure part of the views (tested in pure.test.ts).
import type { TerminalChunk } from "./types"

/**
 * Which part of a live chunk is new, given that `seen` bytes of the session were already written:
 * null when all of it was, else the bytes to write and the new `seen`.
 */
export function freshPart(chunk: TerminalChunk, bytes: Uint8Array, seen: number): { bytes: Uint8Array; seen: number } | null {
  if (chunk.end <= seen) return null
  const start = chunk.end - bytes.length
  return { bytes: start >= seen ? bytes : bytes.subarray(seen - start), seen: chunk.end }
}

import type { DriverKind } from "../driver/types.ts"
import type { Session } from "../sessions/types.ts"
import type { SessionInfo } from "./types.ts"

/** The launcher letter's driver: what a chat with that agent runs on. */
const LANE_DRIVER: Record<string, DriverKind> = { c: "claude", x: "codex", a: "agy", o: "opencode", h: "hermes", f: "free" }
export const laneDriver = (lane: string): DriverKind | null => LANE_DRIVER[lane] ?? null

/** A session id or task ref fit to travel as a terminal's link (Rust takes `[A-Za-z0-9_.#:/-]`, 128 at most); anything else is dropped. */
export const safeOrigin = (raw: string | null | undefined): string | undefined => (raw && raw.length <= 128 && /^[A-Za-z0-9_.#:/-]+$/.test(raw) ? raw : undefined)

/** The terminals open on one launcher, in the list's order. */
export function workerSessions(sessions: SessionInfo[], lane: string): SessionInfo[] {
  return sessions.filter((s) => s.lane === lane)
}

/** The chats a launcher's driver ran, newest first, at most `limit` (8). */
export function workerChats(chats: Session[], lane: string, limit = 8): Session[] {
  const driver = laneDriver(lane)
  if (!driver) return []
  return chats
    .filter((c) => c.driver === driver)
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, limit)
}

/** The terminals whose shell has not ended. */
export const runningShells = (sessions: readonly { alive: boolean }[]): number => sessions.filter((s) => s.alive).length

/** `4 shells`, as Claude Code counts them; Arabic has its own form for one, two, three to ten, and more. */
export function shellsText(n: number, isAr: boolean): string {
  if (!isAr) return n === 1 ? "1 shell" : `${n} shells`
  if (n === 1) return "طرفية واحدة"
  if (n === 2) return "طرفيتان"
  const last = n % 100
  return last >= 3 && last <= 10 ? `${n} طرفيات` : `${n} طرفية`
}
