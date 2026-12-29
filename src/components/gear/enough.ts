// gear — when a request composed in the New tab has "enough" to start by itself. Pure: no React, no IPC, no clock of its
// own: every function takes the time it needs (node --test src/components/gear/enough.test.ts).
//
// The rule (#106, section 3b): the kind of work is chosen and no required detail of its formula is open (Rust says
// `ready`). Then a ring runs for AUTO_START_MS and the request moves to the chat. It runs only when ALL of these hold:
// the person touched something in this opening of the panel, the composition is ready, `startsAlone` (never a film), nothing
// runs, the panel is open, nothing holds it and Esc did not stop it. Any touch, and the release of a hold, start the
// whole time again. It fires once per composition. Opening the panel with remembered choices touches nothing: no ring.

/** How long the request waits at enough, from the last touch or release. */
export const AUTO_START_MS = 5000
/**
 * How long a moving pointer holds the clock. The pointer rule is "moved over the panel in the last 2 s", never "is over
 * the panel": the person has just clicked a choice, so the pointer IS on the panel, and a resting one must not hold the
 * request forever. A field with focus in the panel, or an open list in it, holds until it is left or closed.
 */
export const POINTER_HOLD_MS = 2000

/** What the panel says about the request: `more` to choose, `enough` to start (details left to ask), `full` (nothing left). */
export type Level = "more" | "enough" | "full"

/** Why the clock waits. `outside`: something outside the panel asks it to wait (text in the chat box). */
export type HoldReason = "field" | "list" | "pointer" | "hidden" | "outside"

export interface EnoughState {
  /** The keys the person touched in this opening of the panel (a pick, a field), in order, once each. */
  touched: string[]
  /** The composition on the panel (see [`compKey`]); null: no formula. */
  comp: string | null
  /** A touch changed the choices and the composition for them has not come back yet. */
  pending: boolean
  /** Rust's answer for `comp` alone: no required detail is open. Null: not asked yet, or a newer composition replaced it. */
  ready: boolean | null
  /** How many questions the chat would still ask for `comp`; null with `ready`. */
  questions: number | null
  holds: HoldReason[]
  /** Esc stopped it until the next touch. */
  stopped: boolean
  /** When the clock (re)started; null: no ring. */
  since: number | null
  /** The composition that started once already: it never starts twice. */
  firedFor: string | null
  /** How many times it fired (the hook reads the change). */
  fires: number
}

/** What the page knows from outside the reducer. */
export interface EnoughEnv {
  /** `startsAlone(dept, autoStarts(settings))`. */
  autoStart: boolean
  /** A run is going. */
  busy: boolean
  /** The panel is open. */
  open: boolean
}

export type EnoughEvent =
  | { t: "touch"; key: string; /** the touch changed the choices, so a new composition is on its way */ changed: boolean }
  | { t: "composed"; comp: string | null }
  | { t: "answer"; comp: string; ready: boolean; questions: number }
  | { t: "hold"; reason: HoldReason; on: boolean }
  | { t: "stop" }
  /** The panel closed, the department, repo, sub or block changed, or the request was started by hand. */
  | { t: "reset" }
  /** Time passed, or the environment changed. */
  | { t: "tick" }

export const initialEnough: EnoughState = { touched: [], comp: null, pending: false, ready: null, questions: null, holds: [], stopped: false, since: null, firedFor: null, fires: 0 }

/** The key of a composition: its formula and its slots (never `new`, the reserved one). Null with no formula. */
export function compKey(c: { formula: string | null; set: Record<string, string>; record?: string | null } | null): string | null {
  if (!c?.formula) return null
  const slots = Object.entries(c.set).filter(([k]) => k !== "new").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return JSON.stringify([c.formula, slots, c.record ?? null])
}

/**
 * Whether a department's request may start by itself, over the person's setting. A film never does: its menu is several
 * tabs of choices, read for longer than the ring, and the order starts a whole production. The round button starts it.
 */
export const startsAlone = (dept: string, setting: boolean): boolean => setting && dept !== "video"

/** The level the panel shows: no formula or not ready is `more`; ready with questions left is `enough`; with none, `full`. */
export function levelOf(s: Pick<EnoughState, "comp" | "ready" | "questions" | "pending">): Level {
  if (s.comp === null || s.ready !== true || s.pending) return "more"
  return s.questions === 0 ? "full" : "enough"
}

/** Whether the ring runs now. */
export function ringOn(s: EnoughState, env: EnoughEnv): boolean {
  return s.touched.length > 0 && s.comp !== null && s.ready === true && !s.pending && env.autoStart && !env.busy && env.open && s.holds.length === 0 && !s.stopped && s.firedFor !== s.comp
}

/** The ring's progress 0..1; null with no ring. `reduced` (prefers-reduced-motion) steps it in fifths, one per second. */
export function progressOf(s: Pick<EnoughState, "since">, now: number, reduced = false): number | null {
  if (s.since === null) return null
  const p = Math.min(1, Math.max(0, (now - s.since) / AUTO_START_MS))
  return reduced ? Math.floor(p * 5) / 5 : p
}

/** The slots the person touched: a touched key that is itself a slot, and every slot whose value moved since the first touch. */
export function touchedSlots(touched: readonly string[], baseline: Record<string, string>, set: Record<string, string>): string[] {
  const out = new Set(touched.filter((k) => k in set))
  for (const [k, v] of Object.entries(set)) if (k !== "new" && baseline[k] !== v) out.add(k)
  return [...out]
}

/** The new state after an event at `now`; `state.fires` goes up by one when the request should start. Never mutates. */
export function step(state: EnoughState, event: EnoughEvent, env: EnoughEnv, now: number): EnoughState {
  let s: EnoughState = state
  switch (event.t) {
    case "touch":
      s = { ...s, touched: s.touched.includes(event.key) ? s.touched : [...s.touched, event.key], stopped: false, pending: s.pending || event.changed, since: null }
      break
    case "composed":
      s = event.comp === s.comp ? { ...s, pending: false } : { ...s, comp: event.comp, pending: false, ready: null, questions: null, since: null }
      break
    case "answer":
      // A late answer for an older composition is ignored.
      if (event.comp !== s.comp) return state
      s = { ...s, ready: event.ready, questions: event.ready ? event.questions : null }
      break
    case "hold": {
      const has = s.holds.includes(event.reason)
      if (has === event.on) return state
      s = { ...s, holds: event.on ? [...s.holds, event.reason] : s.holds.filter((r) => r !== event.reason), since: null }
      break
    }
    case "stop":
      s = { ...s, stopped: true, since: null }
      break
    case "reset":
      s = { ...s, touched: [], pending: false, holds: [], stopped: false, since: null }
      break
    case "tick":
      break
  }
  if (!ringOn(s, env)) return s.since === null ? s : { ...s, since: null }
  if (s.since === null) return { ...s, since: now }
  if (now - s.since >= AUTO_START_MS) return { ...s, since: null, firedFor: s.comp, fires: s.fires + 1 }
  return s
}
