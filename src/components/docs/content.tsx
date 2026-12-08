"use client"

// docs — the built-in guide, in two views like Root: the Finder's columns with a reading pane (default), or tiles.
// Typed data (config.ts), no browser, no fetch. The open page is one id, kept when the view changes.
import { ArrowLeftIcon } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { DocIcon, FolderIcon } from "../catalog/icons"
import { Tile, TileGrid } from "../catalog/tile"
import { PageShell } from "../shell/page"
import { Article, blue, FsContext } from "./article"
import { childrenOf, copy, PAGES, type Page } from "./config"
import Finder from "./finder"
import { IndexLink } from "./layout"
import { FullScreenButton } from "./strip"
import { useDocsView, ViewToggle } from "./view"

const upLink = { en: "Up to", ar: "إلى" }

export default function DocsContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [view] = useDocsView()
  const [id, setId] = useState<string | null>(null)
  const columns = view === "columns"
  // Columns always show a page: until one is picked it is the first. Tiles show the grid until one is opened.
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]
  const parent = page.parent ? PAGES.find((p) => p.id === page.parent) : undefined
  const open = !columns && id !== null

  // Full screen is held here, above the strip, so a new page keeps it.
  const [fsOn, setFsOn] = useState(false)
  const fs = useMemo(() => ({ on: fsOn, set: setFsOn }), [fsOn])

  // A new page (or the grid) opens at its top, not where the last one was scrolled to.
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => top.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 }), [id])

  const aside = (
    <>
      {open && <IndexLink label={t(copy.index)} onClick={() => setId(null)} />}
      {open && parent && parent.parent && (
        <button type="button" onClick={() => setId(parent.id)} className={`flex items-center gap-1.5 text-sm ${blue}`}>
          <ArrowLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
          {t(upLink)} {t(parent.title)}
        </button>
      )}
      <div className="flex items-center gap-0.5">
        <ViewToggle lang={lang} />
        {(columns || open) && <FullScreenButton lang={lang} />}
      </div>
    </>
  )

  return (
    // Columns and an opened page fill the window under Back's line, to its end edge (the -me takes back PageShell's end padding); the grid of tiles reads in a column of its own.
    <FsContext value={fs}>
    <PageShell title={t(copy.title)} className={columns || open ? "-me-6 min-h-0 max-w-none flex-1 lg:-me-16" : "max-w-[1240px]"} aside={aside}>
      {columns ? (
        <Finder lang={lang} id={page.id} onPick={setId} />
      ) : (
        <div ref={top} className={open ? "min-h-0 flex-1" : "contents"}>
          {open ? (
            <Article page={page} lang={lang} onPick={setId}>
              {childrenOf(page.id).length > 0 && <PageTiles pages={childrenOf(page.id)} lang={lang} onPick={setId} />}
            </Article>
          ) : (
            <PageTiles pages={PAGES.filter((p) => !p.parent)} lang={lang} onPick={setId} />
          )}
        </div>
      )}
    </PageShell>
    </FsContext>
  )
}

/** Pages as Finder tiles: a folder for a page with children (it still has its own text), a document otherwise. */
function PageTiles({ pages, lang, onPick }: { pages: Page[]; lang: Locale; onPick: (id: string) => void }) {
  const t = tr(lang === "ar")
  return (
    <TileGrid>
      {pages.map((p) => (
        <Tile
          key={p.id}
          natural
          onClick={() => onPick(p.id)}
          icon={childrenOf(p.id).length > 0 ? <FolderIcon /> : <DocIcon glyph="md" />}
          name={t(p.title)}
        />
      ))}
    </TileGrid>
  )
}
