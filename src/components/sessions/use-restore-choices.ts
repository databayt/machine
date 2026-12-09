"use client"

// sessions — what the page remembers between visits: the group-by view and the filter, read back on mount.
// The filter is checked against the data only once that has loaded (see the sanitize effect in the page).
import { useEffect, type Dispatch, type SetStateAction } from "react"

import { FILTER_KEY, VIEW_KEY } from "./config"
import { VIEWS, type Filter, type View } from "./resume-pure"

export function useRestoredChoices(setViewState: Dispatch<SetStateAction<View>>, setFilter: Dispatch<SetStateAction<Filter>>) {
  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY)
      if (VIEWS.includes(v as View)) setViewState(v as View)
    } catch {}
  }, [])

  // The remembered filter comes back on mount; it is checked against the data only once that has loaded.
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null") as Partial<Filter> | null
      if (raw && typeof raw === "object") {
        const str = (v: unknown) => (typeof v === "string" && v ? v : null)
        setFilter({ department: str(raw.department), sub: str(raw.sub), repo: str(raw.repo), block: str(raw.block) })
      }
    } catch {}
  }, [])
}
