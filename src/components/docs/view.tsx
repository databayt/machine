"use client"

import { useCallback, useEffect, useState } from "react"
import { Columns3Icon, LayoutGridIcon } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { copy } from "./config"

export type DocsView = "icons" | "columns"

const KEY = "kun.docs.view"
const EVENT = "kun-docs-view"

/** The Docs page's view, persisted. Read in an effect so the static export hydrates as "columns". */
export function useDocsView(): [DocsView, (v: DocsView) => void] {
  const [view, setView] = useState<DocsView>("columns")

  useEffect(() => {
    const read = () => setView(localStorage.getItem(KEY) === "icons" ? "icons" : "columns")
    read()
    // The toggle and the content mount their own hook; a change must reach both.
    window.addEventListener(EVENT, read)
    return () => window.removeEventListener(EVENT, read)
  }, [])

  const set = useCallback((v: DocsView) => {
    try {
      localStorage.setItem(KEY, v)
    } catch {}
    setView(v)
    window.dispatchEvent(new Event(EVENT))
  }, [])

  return [view, set]
}

/** Two faint icon buttons on Back's line: tiles or columns (the same pair as Root's). */
export function ViewToggle({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [view, setView] = useDocsView()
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
