"use client"

import { useEffect, type RefObject } from "react"

import { createHold, type Snapshot } from "./hold-pure"

/** ⌥Space is a Mac key; elsewhere Alt+Space belongs to the window. */
const IS_MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent)

export interface VoiceKeys {
  /** The mic is idle and able: built, and its model on disk. */
  ready: () => boolean
  /** Able to talk, at once or when the clip being transcribed is done. */
  open: () => boolean
  /** How many times dictation has written into the box: a snapshot older than the last one is not put back. */
  written: () => number
  /** Puts the box back as it was before the held Space typed. */
  untype: (before: Snapshot) => void
  /** `before`: the box without the space the hold typed. */
  begin: (before?: Snapshot) => Promise<void>
  finish: () => Promise<void>
  /** Throws the recording (or the pending transcript) away; false when there was none. */
  cancel: () => boolean
}

/**
 * The keys that talk, while the composer of the mic's form has the keyboard: hold Space (a tap still types one),
 * or hold ⌥Space on a Mac to record from the first press. Esc cancels. `keys` is a ref: the listeners mount once.
 */
export function useVoiceKeys(button: RefObject<HTMLButtonElement | null>, keys: RefObject<VoiceKeys>): void {
  useEffect(() => {
    let altHeld = false
    let armedAt = 0
    /** The snapshot, unless a transcript has landed since it was taken. */
    const fresh = (before?: Snapshot) => (keys.current.written() === armedAt ? before : undefined)
    const box = () => {
      const at = document.activeElement
      return at instanceof HTMLTextAreaElement && button.current?.closest("form")?.contains(at) ? at : null
    }
    const hold = createHold({
      onStart: (before) => {
        // Focus moved while Space was down: nothing to talk into.
        if (box()) void keys.current.begin(fresh(before))
      },
      idle: () => keys.current.ready(),
      onBusy: (before) => {
        const b = fresh(before)
        if (b) keys.current.untype(b)
      },
      onRelease: () => void keys.current.finish(),
    })
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!keys.current.cancel()) return
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        altHeld = false
        hold.reset()
        return
      }
      if (e.isComposing || e.keyCode === 229) return // every key belongs to the input method
      const space = e.code === "Space"
      // Mac only: on Windows Alt+Space opens the window menu.
      if (space && e.altKey && IS_MAC && (altHeld || box())) {
        e.preventDefault()
        if (!altHeld && keys.current.ready()) {
          altHeld = true
          void keys.current.begin()
        }
        return
      }
      const swallow = hold.down({ space, modified: e.altKey || e.ctrlKey || e.metaKey || e.shiftKey, repeat: e.repeat }, () => {
        const el = box()
        if (!el || !keys.current.open()) return null
        armedAt = keys.current.written()
        return { text: el.value, start: el.selectionStart, end: el.selectionEnd }
      })
      if (swallow) e.preventDefault()
    }
    const releaseAlt = () => {
      if (!altHeld) return
      altHeld = false
      void keys.current.finish()
    }
    const release = () => {
      releaseAlt()
      hold.release()
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") release()
      else if (e.key === "Alt") releaseAlt()
    }
    window.addEventListener("keydown", down, true)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", release)
    return () => {
      hold.reset()
      window.removeEventListener("keydown", down, true)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", release)
    }
  }, [button, keys])
}
