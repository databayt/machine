"use client"

// chat — the one quote waiting in the composer (Cite). A tiny store: the button beside a reply puts it here, the composer shows
// it as a chip and takes it with the next send. No chat code outside the composer and the button reads it.
import { useSyncExternalStore } from "react"

import type { Cite } from "./cite-pure"

let current: Cite | null = null
const listeners = new Set<() => void>()

export const getCite = (): Cite | null => current

/** Sets or clears the quote (null) and tells the composer. */
export function setCite(next: Cite | null): void {
  current = next
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useCite = (): Cite | null => useSyncExternalStore(subscribe, getCite, () => null)
