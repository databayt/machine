"use client"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { PageShell } from "../shell/page"
import { copy } from "../menu/config"
import { MenuHome } from "../menu/home"
import { WaitingList } from "./waiting"

/** `/issues/` — the view the mega menu opens on, as a page. */
export default function IssuesPage({ lang }: { lang: Locale }): React.JSX.Element {
  const t = tr(lang === "ar")
  return (
    <PageShell title={t(copy.issues)} className="max-w-6xl">
      <WaitingList lang={lang} />
      <MenuHome lang={lang} active />
    </PageShell>
  )
}
