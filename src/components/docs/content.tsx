"use client"

// docs — the built-in guide: the Finder's columns and the open page as one strip. Typed data (config.ts), no browser, no fetch.
import { useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { PageShell } from "../shell/page"
import { copy, PAGES } from "./config"
import Finder from "./finder"
import { DocsNavContext } from "./step-dialog"
import { FsContext, FullScreenButton } from "./strip"
import { ModelsContext, useLiveModels } from "./use-models"

export default function DocsContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [id, setId] = useState(PAGES[0].id)
  // Full screen is held here, above the strip, so a new page keeps it.
  const [fsOn, setFsOn] = useState(false)
  const fs = useMemo(() => ({ on: fsOn, set: setFsOn }), [fsOn])

  const models = useLiveModels()

  return (
    <ModelsContext value={models}>
    <DocsNavContext value={setId}>
    <FsContext value={fs}>
      {/* The strip fills the window under Back's line, to its end edge (the -me takes back PageShell's end padding). */}
      <PageShell title={t(copy.title)} className="-me-6 min-h-0 max-w-none flex-1 lg:-me-16" aside={<FullScreenButton lang={lang} />}>
        <Finder lang={lang} id={id} onPick={setId} />
      </PageShell>
    </FsContext>
    </DocsNavContext>
    </ModelsContext>
  )
}
