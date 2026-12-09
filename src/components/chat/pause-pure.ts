// chat — the composer's one pause clock: how long a person waits after a key before the box asks for anything. Pure: no React,
// no IPC (node --test src/components/chat/pause.test.ts).
import { normWord } from "./keywords.ts"

/** How many inter-key gaps the clock remembers. */
const KEEP = 8
/** A gap this long is a break in thought, not typing rhythm: it would only stretch the pause, so it is not kept. */
const BREAK_MS = 2000
const MIN_MS = 250
const MAX_MS = 700
const DEFAULT_MS = 350
/** The short pause is this share of the long one, never under SHORT_FLOOR_MS. */
const SHORT_SHARE = 0.6
const SHORT_FLOOR_MS = 150

/** The gaps with the one before this key added (the last 8). `lastMs` is the previous key's time, null for the first key. */
export function noteKey(gaps: number[], nowMs: number, lastMs: number | null): number[] {
  if (lastMs === null) return gaps
  const gap = nowMs - lastMs
  if (!(gap >= 0) || gap > BREAK_MS) return gaps
  return [...gaps, gap].slice(-KEEP)
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/** The long pause: twice the median gap, so a fast typist is answered fast and a slow one is left alone (250 to 700 ms). */
export function pauseFor(gaps: number[]): number {
  if (!gaps.length) return DEFAULT_MS
  return Math.round(Math.min(MAX_MS, Math.max(MIN_MS, 2 * median(gaps))))
}

/** The short pause (the grey completion): most of the long one, never under 150 ms. */
export function shortPauseFor(gaps: number[]): number {
  return Math.round(Math.max(SHORT_FLOOR_MS, pauseFor(gaps) * SHORT_SHARE))
}

/**
 * True when the text ends where a word ends: in whitespace or punctuation, or on a last word that is a whole known term.
 * Nothing that reads the request asks while a word is half typed.
 */
export function atBoundary(text: string, isKnown?: (word: string) => boolean): boolean {
  if (!text) return false
  if (/[\s\p{P}]$/u.test(text)) return true
  const word = /[\p{L}\p{M}\p{N}]+$/u.exec(text)?.[0]
  return !!word && !!isKnown?.(word)
}

/** The next word of a completion with its leading space: what ⌥→ takes. The whole text when it has no word. */
export function nextWord(ghost: string): string {
  return /^\s*\S+/u.exec(ghost)?.[0] ?? ghost
}

/** What the textarea's keys leave for the effects: the recent gaps, the last key's time and the terms the box knows. */
export type PauseClock = { gaps: number[]; last: number | null; known?: ReadonlySet<string> }

const clocks = new WeakMap<object, PauseClock>()

/** The clock of one box, kept by its textarea ref so the keys and the effects share it without state. */
export function clockFor(owner: object): PauseClock {
  let c = clocks.get(owner)
  if (!c) clocks.set(owner, (c = { gaps: [], last: null }))
  return c
}

/** `atBoundary` against a clock's known terms. */
export const boundaryOf = (text: string, clock: PauseClock): boolean => atBoundary(text, (w) => !!clock.known?.has(normWord(w)))
