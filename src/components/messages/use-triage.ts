"use client"

// The mail triage file's contents, read when the list is shown and again whenever the list is asked again (`tick`: new mail,
// a change). Without the file, or outside the app, the index stays empty and the screen shows nothing of it.
import { useEffect, useMemo, useState } from "react"

import { mailTriage } from "./actions"
import { type TriageIndex, triageIndex } from "./triage-pure"
import type { TriageItem } from "./types"

export function useTriage(tick: number): TriageIndex {
  const [items, setItems] = useState<TriageItem[]>([])
  useEffect(() => {
    let live = true
    void mailTriage().then((t) => live && setItems(t))
    return () => {
      live = false
    }
  }, [tick])
  return useMemo(() => triageIndex(items), [items])
}
