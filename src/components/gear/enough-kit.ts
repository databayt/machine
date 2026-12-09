// gear/enough-kit — the shapes of the "enough" clock hook (use-enough.ts): what it is given, what it hands the panel and the chat.
import type { Locale } from "@/components/local/config"
import type { IntentQuestions } from "../intent/types"
import type { StationFocus } from "../pack/types"
import type { Level } from "./enough"
import type { Composed } from "./pure"

/** What a fill of the composed formula needs from the chat: its slots (the chat's own over the panel's) and its focus. */
export type FillInput = (formula: string, set: Record<string, string>) => { set: Record<string, string>; focus: Partial<StationFocus> | null }

export interface EnoughOptions {
  /** The request has enough and its time passed. Absent: the hook does nothing at all. */
  onAutoStart?: () => void
  fillInput?: FillInput
  dept: string
  repo: string
  /** The sub and block: a change of either clears the clock. */
  sub: string
  block: string
  lang: Locale
  busy: boolean
  open: boolean
  /** Something outside the panel asks it to wait (text in the chat box): the clock holds while it is true. */
  hold?: boolean
  /** What the choices compose now. */
  composed: Composed | null
}

/** What the composer and the chat read. */
export interface GearEnough {
  level: Level
  /** The ring, 0..1; null when there is none. */
  progress: number | null
  /** The keys the person touched in this opening of the panel (picks and fields, not slot ids). */
  touched: string[]
  /** The formula slots those touches moved: what `questions` was told. A kind's defaults that moved with it count. */
  touchedSlots: string[]
  /** The questions the chat would ask for this composition; null until asked (and when it cannot say). */
  questions: IntentQuestions | null
  /** Stops the ring until the next touch (Esc). */
  stop: () => void
  /** Clears the clock (a request started by hand). Closing the panel and a change of department, repo, sub or block do it already. */
  reset: () => void
}

/** What the panel hands to its root and to its fields. */
export interface PanelHolds {
  ref: (el: HTMLElement | null) => void | (() => void)
  onPointerMove: () => void
  onPointerLeave: () => void
  onFocus: (e: React.FocusEvent<HTMLElement>) => void
  onBlur: (e: React.FocusEvent<HTMLElement>) => void
}

/** The hook's whole surface: what `useGear` keeps for itself, and what it hands the panels and the chat. */
export interface EnoughKit {
  enough: GearEnough
  /** The person touched a choice (`changed`: the choices are not what they were, so a new composition is coming). */
  touch: (key: string, changed: boolean) => void
  /** A composition came back from the station (every time, also the same one again). */
  composed: (c: Composed | null) => void
  /** Whether the ring is on the screen now. */
  ringing: boolean
  panel: PanelHolds
}
