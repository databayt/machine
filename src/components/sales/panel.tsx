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
import { FunnelView, PipelineView, TemplatesView, TodayView, WaveView } from "./views"

/** `onFormula`: a row asked to start a department formula in the chat (the gear composes it). */
export function SalesPanel({ view, lang, onFormula }: { view: View; lang: Locale; onFormula?: StartFormula }) {
  const t = tr(lang === "ar")
  const { inApp, state, failed, names, owners, companies, namesError, reload } = useSales()
  const mine = useMine(companies, owners, !!inApp)

  if (!inApp) return null
  if (view === "pipeline") return <PipelineView lang={lang} onFormula={onFormula} />
  if (view === "funding") return <FundingView lang={lang} />
  if (!state) return <Muted>{t(failed ? copy.failed : copy.loading)}</Muted>
  const onChange = () => void reload()
  // Today carries the wave: a wave waiting for its yes, or being sent by hand, is today's work too.
  if (view === "today")
    return (
      <div className="flex flex-col gap-5">
        {state.wave ? (
          <Section label={t(copy.wave)}>
            <WaveView wave={state.wave} names={names} owners={owners} lang={lang} onChange={onChange} />
          </Section>
        ) : null}
        <Section label={state.wave ? t(copy.people) : null}>
          <TodayView today={state.today} names={names} owners={owners} mine={mine} onFormula={onFormula} namesError={namesError} lang={lang} onChange={onChange} />
        </Section>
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
