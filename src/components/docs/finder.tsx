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

  // Keep the newest column or pane in view, whichever side the page grows toward.
  useEffect(() => {
    track.current?.lastElementChild?.scrollIntoView({ inline: "nearest", block: "nearest" })
  }, [path.length])

  const entry = (p: Page): ColumnEntry => ({ name: p.id, label: t(p.title), kind: childrenOf(p.id).length ? "dir" : "file", size: 0, modified: 0, blocked: false })
  const lists = [PAGES.filter((p) => !p.parent), ...path.map((pid) => childrenOf(pid)).filter((c) => c.length > 0)]

  return (
    <div ref={track} className="flex min-h-80 min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
      {lists.map((pages, i) => (
        <Column
          key={i}
          flush={i === 0}
          className="w-52"
          entries={pages.map(entry)}
          selected={path[i]}
          active={i === path.length - 1}
          isAr={isAr}
          onPick={(e) => onPick(e.name)}
        />
      ))}
      {/* Keyed by page: each page opens at its top. Never narrower than a reading line, unless the window is. */}
      <div key={page.id} className="min-w-[min(32rem,100%)] flex-1 overflow-y-auto p-4">
        <Article page={page} lang={lang} onPick={onPick} />
      </div>
    </div>
  )
}
