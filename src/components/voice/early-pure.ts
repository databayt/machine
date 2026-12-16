// voice — when to decode a dictation early: the person has spoken and then been quiet for a moment, so they are about to
// let go of Space. Only a guess, and a wrong one costs some work: `early.rs` decides on the audio whether the early text
// may stand. The same levels as there. No React, no IPC (node --test src/components/voice/early-pure.test.ts).

/** Quiet for this long after speech is a pause worth decoding in (ms). */
export const EARLY_PAUSE_MS = 240
/** A clip longer than this waits for the release: one whisper pass covers 30 seconds. */
export const EARLY_MAX_SECONDS = 28
const WINDOW_MS = 30
const KEEP = 333 // ten seconds of windows
const ROOM_DB = 6
const QUIET_DB = -52
const LOUD_DB = -38
/** Louder than this is somebody speaking. */
const VOICE_DB = -42
const NOTHING_DB = -100

export interface PauseWatch {
  /** Takes the next samples; true while the person is in a pause that has not been offered yet. */
  feed: (chunk: Float32Array) => boolean
  /** The clip so far is being decoded: no more offers until something is said again. */
  offered: () => void
}

export function pauseWatch(sampleRate: number): PauseWatch {
  const step = Math.max(1, Math.floor((sampleRate * WINDOW_MS) / 1000))
  const need = Math.ceil(EARLY_PAUSE_MS / WINDOW_MS)
  const levels: number[] = []
  let squares = 0
  let counted = 0
  let heard = false
  let quiet = 0 // quiet windows in a row
  let done = false
  const window = (db: number) => {
    levels.push(db)
    if (levels.length > KEEP) levels.shift()
    const room = [...levels].sort((a, b) => a - b)[Math.floor(levels.length / 10)]
    const limit = Math.min(LOUD_DB, Math.max(QUIET_DB, room + ROOM_DB))
    if (db <= limit) {
      quiet++
      return
    }
    quiet = 0
    done = false
    if (db > VOICE_DB) heard = true
  }
  return {
    feed: (chunk) => {
      for (const v of chunk) {
        squares += v * v
        if (++counted < step) continue
        window(squares > 0 ? Math.max(NOTHING_DB, 10 * Math.log10(squares / counted)) : NOTHING_DB)
        squares = counted = 0
      }
      return heard && !done && quiet >= need
    },
    offered: () => {
      done = true
    },
  }
}
