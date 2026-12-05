"use client"

// sales — one view of Sales inside the home page gear (a tab whose source is `sales-<view>`). Bare: no title, no
// page; the gear's tab row is the navigation. The pipeline reads the CRM itself; the other views read the loop's files.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { copy } from "./config"
import type { View } from "./pure"
import { useSales } from "./use-sales"
import { FundingView } from "./funding-view"
import { FunnelView, PipelineView, TemplatesView, TodayView, WaveView } from "./views"

export function SalesPanel({ view, lang }: { view: View; lang: Locale }) {
  const t = tr(lang === "ar")
  const { inApp, state, failed, names, namesError, reload } = useSales()

  if (!inApp) return null
  if (view === "pipeline") return <PipelineView lang={lang} />
  if (view === "funding") return <FundingView lang={lang} />
  if (!state) return <Muted>{t(failed ? copy.failed : copy.loading)}</Muted>
  if (view === "today") return <TodayView today={state.today} names={names} namesError={namesError} lang={lang} onChange={() => void reload()} />
  if (view === "wave") return <WaveView wave={state.wave} names={names} lang={lang} onChange={() => void reload()} />
  if (view === "funnel") return <FunnelView metrics={state.metrics} lang={lang} />
  return <TemplatesView metrics={state.metrics} lang={lang} />
}
