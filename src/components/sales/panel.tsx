"use client"

// sales — one view of Sales inside the home page gear (a tab whose source is `sales-<view>`). Bare: no title, no
// page; the gear's tab row is the navigation. The pipeline reads the CRM itself; the other views read the loop's files.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { copy } from "./config"
import type { View } from "./view"
import { useMine, useSales } from "./use-sales"
import type { StartFormula } from "./row-actions"
import { FundingView } from "./funding-view"
import { ChatsView } from "./chats-view"
import { CrmBoard } from "./crm-board"
import { DoorsView } from "./doors-view"
import { FunnelView } from "./funnel-view"
import { LineView } from "./line-view"
import { PipelineView } from "./pipeline-view"
import { TemplatesView } from "./templates-view"
import { TodayView } from "./today-view"
import { QueueView } from "./queue-view"
import { OutView } from "./out-view"
import { RunnerRow } from "./runner-row"
import { NewView } from "./new-view"
import { WordsView } from "./words-view"
import type { JobSpec } from "./jobs"

/** `onFormula`: a row asked to start a department formula in the chat (the gear composes it). `onWave`: opens the Queue tab. */
/** `repo` and `sub`: the gear's selection; the Due board follows them (hogwarts reads its payments, any other repo its own sub). */
type Props = { view: View; lang: Locale; repo?: string; sub?: string; onFormula?: StartFormula; onWave?: () => void; /** The department's jobs from the settings (their confirm texts): Sending's lane switches and New leads' jobs use them. */ jobs?: JobSpec[] }

export function SalesPanel(props: Props) {
  // The outreach line, the live chats and the doors read kun's routes, not the loop's files: they never load the state.
  if (props.view === "line") return <LineView lang={props.lang} repo={props.repo} />
  if (props.view === "chats") return <ChatsView lang={props.lang} />
  if (props.view === "doors") return <DoorsView lang={props.lang} />
  if (props.view === "out")
    return (
      <div className="flex flex-col gap-3">
        <RunnerRow lang={props.lang} />
        <OutView lang={props.lang} repo={props.repo} jobs={props.jobs ?? []} />
      </div>
    )
  if (props.view === "new") return <NewView lang={props.lang} jobs={props.jobs ?? []} />
  if (props.view === "words") return <WordsView lang={props.lang} />
  return <StatePanel {...props} />
}

function StatePanel({ view, lang, repo = "hogwarts", sub = "", onFormula, onWave }: Props) {
  const t = tr(lang === "ar")
  const { inApp, state, failed, names, owners, companies, namesError, reload } = useSales()
  const mine = useMine(companies, owners, !!inApp)

  if (!inApp) return null
  if (view === "pipeline") return <PipelineView lang={lang} onFormula={onFormula} />
  if (view === "funding") return <FundingView lang={lang} />
  // Due: today's payments to collect (a hogwarts file), then the repo's board (hogwarts: payments; another repo: its own sub).
  if (view === "due") {
    const payments = state && repo === "hogwarts" ? { ...state.today, rows: state.today.due } : null
    return (
      <div className="flex flex-col gap-4">
        {state && payments && payments.rows.length > 0 ? <TodayView today={payments} names={names} owners={owners} mine={mine} onFormula={onFormula} namesError={namesError} lang={lang} onChange={() => void reload()} /> : null}
        <CrmBoard repo={repo} sub={repo === "hogwarts" ? "payments" : sub || "deals"} lang={lang} onFormula={onFormula} />
      </div>
    )
  }
  if (!state) return <Muted>{t(failed ? copy.failed : copy.loading)}</Muted>
  const onChange = () => void reload()
  if (view === "today") return <TodayView today={state.today} names={names} owners={owners} mine={mine} onFormula={onFormula} namesError={namesError} lang={lang} onChange={onChange} />
  if (view === "wave") return <QueueView state={state} names={names} owners={owners} lang={lang} repo={repo} onChange={onChange} onFormula={onFormula} />
  // The funnel: every step with its schools, the math, then which opener gets replies (once something was sent).
  if (view === "funnel") {
    const used = state.metrics.variants.filter((v) => v.sent > 0)
    return (
      <div className="flex flex-col gap-4">
        <FunnelView state={state} names={names} owners={owners} lang={lang} onChange={onChange} onFormula={onFormula} onWave={onWave} />
        {used.length > 0 ? (
          <Section label={t(copy.templates)}>
            <TemplatesView metrics={{ ...state.metrics, variants: used }} lang={lang} />
          </Section>
        ) : null}
      </div>
    )
  }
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
