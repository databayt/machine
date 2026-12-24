"use client"

// docs/finder — the Docs guide as macOS Finder's column view, in one strip with the page: the top pages in the first column, a
// column of children for each selected page that has any, and the selected page's content right after them, all in one scroller.
// A page with children is a folder that also has its own text, so selecting it opens both. The selection is one page id; the trail
// climbs `parent`. Every pick slides the strip so the last two columns rest at its start edge with the content beside them.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Column, type ColumnEntry } from "../files/browser"
import { Article } from "./article"
import { childrenOf, pathOf, type Page } from "./config"
import { usePages } from "./pages"

export default function Finder({
  lang,
  id,
  onPick,
  live,
}: {
  lang: Locale
  id: string
  onPick: (id: string) => void
  /** Live widgets by slot id, for the blocks that name one. */
  live?: Record<string, React.ReactNode>
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const all = usePages()
  const path = pathOf(id, all)
  const page = all.find((p) => p.id === id) ?? all[0]

  const entry = (p: Page): ColumnEntry => ({ name: p.id, label: t(p.title), kind: childrenOf(p.id, all).length ? "dir" : "file", size: 0, modified: 0, blocked: false })
  const lists = [all.filter((p) => !p.parent), ...path.map((pid) => childrenOf(pid, all)).filter((c) => c.length > 0)]

  const columns = lists.map((pages, i) => (
    <Column
      key={i}
      flush={i === 0}
      // No line between columns, no wash or ring behind a row: the open page is darker text, as in the sidebar. The keyboard's place is an underline.
      className="w-40 border-e-0 [&_button]:gap-1.5 [&_button]:bg-transparent [&_button]:px-1.5 [&_button]:text-[13px] [&_button]:text-muted-foreground [&_button]:focus-visible:underline [&_button]:focus-visible:ring-0 [&_button[aria-current]]:font-medium [&_button[aria-current]]:text-foreground [&_ul]:px-1"
      entries={pages.map(entry)}
      selected={path[i]}
      active={i === path.length - 1}
      isAr={isAr}
      onPick={(e) => onPick(e.name)}
    />
  ))
  return (
    <div className="flex min-h-80 min-w-0 flex-1 flex-col">
      <Article key={isAr ? "ar" : "en"} page={page} lang={lang} onPick={onPick} columns={columns} live={live} rest={Math.max(0, lists.length - 2)} />
    </div>
  )
}
