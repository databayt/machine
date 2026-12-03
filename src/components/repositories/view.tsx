"use client"

import { useCallback, useEffect, useState } from "react"
import { LayoutGridIcon, ListIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { copy, tr } from "./config"

export type ReposView = "grid" | "list"

const KEY = "kun.repos.view"
const EVENT = "kun-repos-view"

/** The Repos tab's view, persisted. Read in an effect so the static export hydrates as "grid". */
export function useReposView(): [ReposView, (v: ReposView) => void] {
  const [view, setView] = useState<ReposView>("grid")

  useEffect(() => {
    const read = () => setView(localStorage.getItem(KEY) === "list" ? "list" : "grid")
    read()
    // The toggle and the content mount their own hook; a change must reach both.
    window.addEventListener(EVENT, read)
    return () => window.removeEventListener(EVENT, read)
  }, [])

  const set = useCallback((v: ReposView) => {
    try {
      localStorage.setItem(KEY, v)
    } catch {}
    setView(v)
    window.dispatchEvent(new Event(EVENT))
  }, [])

  return [view, set]
}

/** Two faint icon buttons on Back's line: folder tiles or a list. */
export function ViewToggle({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [view, setView] = useReposView()
  const options = [
    { id: "grid", label: copy.grid, Icon: LayoutGridIcon },
    { id: "list", label: copy.list, Icon: ListIcon },
  ] as const

  return (
    <div className="flex items-center gap-0.5">
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={t(label)}
          aria-pressed={view === id}
          title={t(label)}
          onClick={() => setView(id)}
          className={cn(
            "flex size-6 items-center justify-center rounded transition-colors hover:text-muted-foreground",
            view === id ? "text-muted-foreground" : "text-muted-foreground/40",
          )}
        >
          <Icon className="size-3.5" strokeWidth={1.75} />
        </button>
      ))}
    </div>
  )
}
