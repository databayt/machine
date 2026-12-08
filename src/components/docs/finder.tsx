"use client"

// docs/finder — the Docs guide as macOS Finder's column view: the top pages in the first column, a column of children
// for each selected page that has any, and the selected page itself in the last pane. A page with children is a folder
// that also has its own text, so selecting it opens both. The selection is one page id; the trail climbs `parent`.
import { useEffect, useRef } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Column, type ColumnEntry } from "../files/browser"
import { Article } from "./article"
import { childrenOf, pathOf, PAGES, type Page } from "./config"

export default function Finder({ lang, id, onPick }: { lang: Locale; id: string; onPick: (id: string) => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const track = useRef<HTMLDivElement>(null)
  const path = pathOf(id)
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]

  // Every pick slides to the end: the last two columns and the page. The older columns wait one sideways scroll back.
  useEffect(() => {
    const el = track.current
    if (!el) return
    const end = el.scrollWidth - el.clientWidth
    el.scrollTo({ left: isAr ? -end : end, behavior: "smooth" })
  }, [id, isAr])

  const entry = (p: Page): ColumnEntry => ({ name: p.id, label: t(p.title), kind: childrenOf(p.id).length ? "dir" : "file", size: 0, modified: 0, blocked: false })
  const lists = [PAGES.filter((p) => !p.parent), ...path.map((pid) => childrenOf(pid)).filter((c) => c.length > 0)]

  return (
    <div ref={track} className="flex min-h-80 min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
      {lists.map((pages, i) => (
        <Column
          key={i}
          flush={i === 0}
          // No wash or ring behind a row: the open page is darker text, as in the sidebar. The keyboard's place is an underline.
          className="w-40 [&_button]:gap-1.5 [&_button]:bg-transparent [&_button]:px-1.5 [&_button]:text-[13px] [&_button]:text-muted-foreground [&_button]:focus-visible:underline [&_button]:focus-visible:ring-0 [&_button[aria-current]]:font-medium [&_button[aria-current]]:text-foreground [&_ul]:px-1"
          entries={pages.map(entry)}
          selected={path[i]}
          active={i === path.length - 1}
          isAr={isAr}
          onPick={(e) => onPick(e.name)}
        />
      ))}
      {/* Keyed by page: each page opens at its top. At least the track less two columns (2 × w-40), so a third column
          overflows and the track can slide it away; never narrower than a reading line, unless the window is. */}
      <div key={page.id} className="min-w-[max(100%-20rem,min(32rem,100%))] flex-1 overflow-y-auto p-4">
        <Article page={page} lang={lang} onPick={onPick} />
      </div>
    </div>
  )
}
