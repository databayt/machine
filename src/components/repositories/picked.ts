"use client"

import { useCallback, useEffect, useState } from "react"

import { parsePicked, togglePick, type PickedRepo } from "./pure"

export type { PickedRepo }

const KEY = "kun.repos.picked"
const EVENT = "kun-repos-picked"

/**
 * The repos picked as chat context, persisted. Read in an effect so the static export hydrates empty.
 * The Repos tab and the chat composer each mount their own hook; the event keeps them one list.
 */
export function usePickedRepos() {
  const [picked, setPicked] = useState<PickedRepo[]>([])

  useEffect(() => {
    const read = () => setPicked(parsePicked(localStorage.getItem(KEY)))
    read()
    window.addEventListener(EVENT, read)
    window.addEventListener("storage", read)
    return () => {
      window.removeEventListener(EVENT, read)
      window.removeEventListener("storage", read)
    }
  }, [])

  /** Applies `f` to what is stored right now (not to this hook's render), so two hooks never overwrite each other. */
  const write = useCallback((f: (have: PickedRepo[]) => PickedRepo[]) => {
    const next = f(parsePicked(localStorage.getItem(KEY)))
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
    setPicked(next)
    window.dispatchEvent(new Event(EVENT))
  }, [])

  const toggle = useCallback((p: PickedRepo) => write((have) => togglePick(have, p)), [write])
  const remove = useCallback((key: string) => write((have) => have.filter((h) => h.key !== key)), [write])
  const clear = useCallback(() => write(() => []), [write])

  return { picked, toggle, remove, clear }
}
