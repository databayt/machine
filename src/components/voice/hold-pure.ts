// Hold Space to talk, as in Claude Code's voice mode: a tap types a space, a hold records until release.
// Pure: no React, no DOM; the timer is passed in by the tests.

/** Held this long, Space is talking. Under it, it was typing. */
export const HOLD_SPACE_MS = 450

/** The box as it was before the Space was typed: put back when the hold turns out to be talk. */
export interface Snapshot {
  text: string
  start: number
  end: number
}

export interface HoldOptions {
  /** The hold is long enough: start recording. */
  onStart: (before: Snapshot) => void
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

export interface Hold {
  down: (key: { space: boolean; modified: boolean; repeat: boolean }, before: () => Snapshot | null) => boolean
  release: () => void
  reset: () => void
}

export function createHold({ onStart, onRelease, delay = HOLD_SPACE_MS, later = timer }: HoldOptions): Hold {
  let state: "idle" | "armed" | "held" = "idle"
  let disarm: (() => void) | null = null

  const reset = () => {
    disarm?.()
    disarm = null
    state = "idle"
  }

  const release = () => {
    const was = state
    reset()
    if (was === "held") onRelease()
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
      disarm = later(() => {
        disarm = null
        state = "held"
        onStart(snapshot)
      }, delay)
      return false // the space types at once; the hold takes it back
    },
    /** Space came up, or the window lost focus. */
    release,
    /** Forget the hold without stopping anything (Esc already cancelled the recording). */
    reset,
  }
}
