// Hold Space to talk, as in Claude Code's voice mode: a tap types a space, a hold records until release.
// Pure: no React, no DOM; the timer is passed in by the tests.

/** Held this long, Space is talking. Under it, it was typing. */
export const HOLD_SPACE_MS = 450
/** Held this long, the microphone opens quietly, so the first words are not lost. A tapped Space is shorter. */
export const ARM_SPACE_MS = 150

/** The box as it was before the Space was typed: put back when the hold turns out to be talk. */
export interface Snapshot {
  text: string
  start: number
  end: number
}

export interface HoldOptions {
  /** The hold is long enough: start recording. No snapshot after a wait: the box has moved on. */
  onStart: (before?: Snapshot) => void
  /** False while the last clip is still being transcribed: the recording waits, Space still down. */
  idle?: () => boolean
  /** Held, but not idle yet: take the typed space back. */
  onBusy?: (before: Snapshot) => void
  /** Space is still down after `armDelay`: open the microphone, shown to nobody yet. */
  onArm?: () => void
  /** Armed, then it was typing after all: throw that recording away. */
  onDisarm?: () => void
  armDelay?: number
  /** Space came up after a start: stop and transcribe. */
  onRelease: () => void
  delay?: number
  /** Runs `fn` later; returns the cancel. */
  later?: (fn: () => void, ms: number) => () => void
}

const timer = (fn: () => void, ms: number) => {
  const id = setTimeout(fn, ms)
  return () => clearTimeout(id)
}

/** How often a held Space looks again while the last clip is transcribed. */
const AGAIN_MS = 100

export interface Hold {
  down: (key: { space: boolean; modified: boolean; repeat: boolean }, before: () => Snapshot | null) => boolean
  release: () => void
  reset: () => void
}

export function createHold(options: HoldOptions): Hold {
  const { onStart, onRelease, idle = () => true, onBusy, onArm, onDisarm, armDelay = ARM_SPACE_MS, delay = HOLD_SPACE_MS, later = timer } = options
  let state: "idle" | "armed" | "held" = "idle"
  let disarm: (() => void) | null = null
  let started = false
  let primed = false

  const start = (before?: Snapshot) => {
    disarm = null
    if (idle()) {
      started = true
      onStart(before)
      return
    }
    if (before) onBusy?.(before)
    disarm = later(() => start(), AGAIN_MS)
  }

  const hold = (snapshot: Snapshot) => {
    state = "held"
    start(snapshot)
  }

  /** The wait before talking: in two parts when there is a microphone to open on the way. */
  const wait = (snapshot: Snapshot) => {
    if (!onArm) return later(() => hold(snapshot), delay)
    return later(() => {
      if (idle()) {
        primed = true
        onArm()
      }
      disarm = later(() => hold(snapshot), delay - armDelay)
    }, armDelay)
  }

  const reset = () => {
    if (primed && !started) onDisarm?.()
    primed = false
    disarm?.()
    disarm = null
    state = "idle"
    started = false
  }

  const release = () => {
    const was = started
    reset()
    if (was) onRelease()
  }

  return {
    /**
     * A key went down. True: swallow it (a repeat of the held Space). `before` is asked only for a fresh, bare
     * Space and answers null when talking is not possible there, which leaves Space an ordinary key.
     */
    down(key: { space: boolean; modified: boolean; repeat: boolean }, before: () => Snapshot | null): boolean {
      if (state !== "idle") {
        if (key.space) return true
        // Typing went on (rollover): it was a space between words. A running recording is left alone.
        if (state === "armed") reset()
        return false
      }
      if (!key.space || key.modified || key.repeat) return false
      const snapshot = before()
      if (!snapshot) return false
      state = "armed"
      disarm = wait(snapshot)
      return false // the space types at once; the hold takes it back
    },
    /** Space came up, or the window lost focus. */
    release,
    /** Forget the hold without stopping anything (Esc already cancelled the recording). */
    reset,
  }
}
