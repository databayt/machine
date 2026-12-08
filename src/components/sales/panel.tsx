"use client"

// sales — one view of Sales inside the home page gear (a tab whose source is `sales-<view>`). Bare: no title, no
// page; the gear's tab row is the navigation. The pipeline reads the CRM itself; the other views read the loop's files.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { copy } from "./config"
import type { View } from "./pure"
import { useMine, useSales } from "./use-sales"
import type { StartFormula } from "./row-actions"
import { FundingView } from "./funding-view"
import { CrmBoard } from "./crm-board"
import { rowsOfKind, waveWaits } from "./pure"
import { FunnelView, PipelineView, TemplatesView, TodayView, WaveView, WaveWaitsLine } from "./views"

/** `onFormula`: a row asked to start a department formula in the chat (the gear composes it). `onWave`: opens Leads › Wave. */
export function SalesPanel({ view, lang, onFormula, onWave }: { view: View; lang: Locale; onFormula?: StartFormula; onWave?: () => void }) {
  const t = tr(lang === "ar")
  const { inApp, state, failed, names, owners, companies, namesError, reload } = useSales()
  const mine = useMine(companies, owners, !!inApp)

  if (!inApp) return null
  if (view === "pipeline") return <PipelineView lang={lang} onFormula={onFormula} />
  if (view === "funding") return <FundingView lang={lang} />
  // Due: today's payments to collect, then the payments board of hogwarts.
  if (view === "due") {
    const payments = state ? { ...state.today, rows: rowsOfKind(state.today.rows, "payment") } : null
    return (
      <div className="flex flex-col gap-4">
        {state && payments && payments.rows.length > 0 ? <TodayView today={payments} names={names} owners={owners} mine={mine} onFormula={onFormula} namesError={namesError} lang={lang} onChange={() => void reload()} /> : null}
        <CrmBoard repo="hogwarts" sub="payments" lang={lang} onFormula={onFormula} />
      </div>
    )
  }
  if (!state) return <Muted>{t(failed ? copy.failed : copy.loading)}</Muted>
  const onChange = () => void reload()
  // Today no longer embeds the wave: one line says it waits (the Wave tab is where it is read and approved).
  if (view === "today")
    return (
      <div className="flex flex-col gap-3">
        {waveWaits(state.wave) ? <WaveWaitsLine wave={state.wave} lang={lang} onWave={onWave} /> : null}
        <TodayView today={state.today} names={names} owners={owners} mine={mine} onFormula={onFormula} namesError={namesError} lang={lang} onChange={onChange} />
      </div>
    )
  if (view === "wave") return <WaveView wave={state.wave} names={names} owners={owners} lang={lang} onChange={onChange} />
  // Numbers: the funnel (money first), then which opener gets replies.
  if (view === "funnel")
    return (
      <div className="flex flex-col gap-5">
        <FunnelView metrics={state.metrics} lang={lang} />
        {state.metrics.variants.length > 0 ? (
          <Section label={t(copy.templates)}>
            <TemplatesView metrics={state.metrics} lang={lang} />
          </Section>
        ) : null}
      </div>
    )
  return <TemplatesView metrics={state.metrics} lang={lang} />
}

/** A quiet label over a part of a tab; no label, no heading. */
function Section({ label, children }: { label: string | null; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {label ? <span className="text-muted-foreground text-xs">{label}</span> : null}
      {children}
    </section>
  )
}
