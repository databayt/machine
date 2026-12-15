"use client"

// voice — whether a voice conversation is open, and which. The button in the composer opens it; the screen lives above the
// composer (converse-host.tsx), because the first spoken line turns an empty chat into a transcript with a new composer.
import { useSyncExternalStore } from "react"

let talk: string | null = null
const listeners = new Set<() => void>()

function set(next: string | null): void {
  talk = next
  for (const l of listeners) l()
}

export const openConverse = (): void => set(crypto.randomUUID())
export const closeConverse = (): void => set(null)

/** The open conversation's id, or null. */
export const useTalk = (): string | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => talk,
    () => null,
  )
