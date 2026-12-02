"use client"

import { useCallback, useEffect, useState } from "react"
import { Columns3Icon, LayoutGridIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { copy, tr } from "./config"

export type RootView = "icons" | "columns"

const KEY = "kun.root.view"
const EVENT = "kun-root-view"

/** The Root page's view, persisted. Read in an effect so the static export hydrates as "icons". */
export function useRootView(): [RootView, (v: RootView) => void] {
  const [view, setView] = useState<RootView>("icons")

  useEffect(() => {
    const read = () => setView(localStorage.getItem(KEY) === "columns" ? "columns" : "icons")
    read()
    // Home, ClaudeDir and Finder each mount their own hook; a change must reach the route too.
    window.addEventListener(EVENT, read)
    return () => window.removeEventListener(EVENT, read)
  }, [])

  const set = useCallback((v: RootView) => {
    try {
      localStorage.setItem(KEY, v)
    } catch {}
    setView(v)
    window.dispatchEvent(new Event(EVENT))
  }, [])

  return [view, set]
}

/** Two faint icon buttons on Back's line: tiles or the Finder's columns. */
export function ViewToggle({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [view, setView] = useRootView()
  const options = [
    { id: "icons", label: copy.viewIcons, Icon: LayoutGridIcon },
    { id: "columns", label: copy.viewColumns, Icon: Columns3Icon },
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
