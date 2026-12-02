"use client"

// sales — the Sales place. `/sales/?view=` swaps in one view (today, wave, funnel, templates, pipeline); no view is Today. Bare: no
// title, toolbar, tabs or links; the sidebar's children are the views. Read in the client (static export).
import { useSearchParams } from "next/navigation"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { OpenInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { Muted } from "../support/parts"
import { copy } from "./config"
import { DEFAULT_VIEW, viewOf } from "./pure"
import { useSales } from "./use-sales"
import { FunnelView, PipelineView, TemplatesView, TodayView, WaveView } from "./views"

export default function Sales({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const view = viewOf(useSearchParams().get("view")) ?? DEFAULT_VIEW
  const { inApp, state, failed, names, reload } = useSales()

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  // The pipeline reads the CRM itself; every other view reads the loop's files.
  if (view === "pipeline")
    return (
      <PageShell title={t(copy[view])} className="max-w-6xl">
        <PipelineView lang={lang} />
      </PageShell>
    )
  if (!state)
    return (
      <PageShell title={t(copy.title)}>
        <Muted>{t(failed ? copy.failed : copy.loading)}</Muted>
      </PageShell>
    )
  return (
    <PageShell title={t(copy[view])} className="max-w-6xl">
      {view === "today" && <TodayView today={state.today} names={names} lang={lang} onChange={() => void reload()} />}
      {view === "wave" && <WaveView wave={state.wave} names={names} lang={lang} onChange={() => void reload()} />}
      {view === "funnel" && <FunnelView metrics={state.metrics} lang={lang} />}
      {view === "templates" && <TemplatesView metrics={state.metrics} lang={lang} />}
    </PageShell>
  )
}
