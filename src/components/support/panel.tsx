"use client"

// support — the Support place inside the chat box: the gear beside send (the Video department's pattern)
// opens this panel above the box. With a `view` (the gear's own tab: Waiting, Open, Knowledge, Trial, Run now) the panel draws that one
// bare view as flat rows, like Sales; with none (an older kun with no settings document) it keeps its own nested row of tabs.
import { useState } from "react"

import { cn } from "@/lib/utils"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { CaseCards, Refresh, Waiting } from "./cases"
import { ChannelsView } from "./channels"
import { GapsView } from "./gaps"
import { GuidesView } from "./guides"
import { ReportBoard } from "./board"
import { stageOfView } from "./board-pure"
import { VideosView } from "./videos"
import type { StartSupportFormula } from "./help-pure"
import { copy } from "./config"
import { Knowledge } from "./kb"
import { Jobs, Lanes } from "./lanes"
import { FlatProvider, Muted } from "./parts"
import { HELP_VIEWS, counts, openCases, waitingCases, type DeskView, type HelpView, type SupportView } from "./view"
import { Trial } from "./trial"
import { useSupport } from "./use-support"

const TABS: DeskView[] = ["waiting", "open", "knowledge", "lanes", "jobs", "trial"]

/**
 * `onFormula`: a row asked to start a department formula in the chat (the gear composes it from the formula id and the request's
 * sentence); without it the rows only list or open their link.
 */
export function SupportPanel({ view, lang, onFormula }: { view?: SupportView; lang: Locale; onFormula?: StartSupportFormula }): React.JSX.Element {
  // The channels, knowledge and reports subs read files and GitHub, not the loop's state: they never wait for it.
  if (view && isHelpView(view)) return <HelpPanel view={view} lang={lang} onFormula={onFormula} />
  return <DeskPanel view={view} lang={lang} />
}

const isHelpView = (v: SupportView): v is HelpView => (HELP_VIEWS as readonly string[]).includes(v)

function HelpPanel({ view, lang, onFormula }: { view: HelpView; lang: Locale; onFormula?: StartSupportFormula }): React.JSX.Element {
  return (
    <FlatProvider value>
      {(view === "whatsapp" || view === "chatbot" || view === "doors" || view === "health") && <ChannelsView view={view} lang={lang} />}
      {view === "guides" && <GuidesView lang={lang} />}
      {view === "videos" && <VideosView lang={lang} />}
      {view === "gaps" && <GapsView lang={lang} onFormula={onFormula} />}
      {(view === "reports" || view === "accepted" || view === "fixing") && (
        <ReportBoard key={view} lang={lang} nav={{ stage: view === "reports" ? null : stageOfView(view), item: null }} />
      )}
    </FlatProvider>
  )
}

function DeskPanel({ view, lang }: { view?: Exclude<SupportView, HelpView>; lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { state, failed, now, reload } = useSupport()
  const [tab, setTab] = useState<DeskView>("waiting")
  const again = () => void reload()

  if (!state) return <div className={view ? undefined : "p-4"}><Muted>{t(failed ? copy.failed : copy.loading)}</Muted></div>
  const cases = state.cases.cases

  if (view)
    return (
      <FlatProvider value>
        <div className="flex flex-col gap-3" dir={isAr ? "rtl" : "ltr"}>
          {view === "waiting" && <Waiting cases={waitingCases(cases)} sends={state.sends} lang={lang} now={now} t={t} onChange={again} />}
          {view === "open" && (
            <>
              <CaseCards cases={openCases(cases)} lang={lang} view="open" now={now} t={t} empty={t(copy.noCases)} column />
              <Refresh t={t} onChange={again} />
            </>
          )}
          {view === "knowledge" && <Knowledge entries={state.kb.entries} t={t} onChange={again} />}
          {view === "trial" && <Trial marking={state.toMark} lang={lang} now={now} t={t} onChange={again} />}
          {view === "jobs" && (
            <>
              <Jobs runs={state.runs} groups={state.groups} now={now} isAr={isAr} t={t} onChange={again} />
              <Collapsible>
                <CollapsibleTrigger className="text-muted-foreground hover:text-foreground text-xs transition-colors">{t(copy.lanes)}</CollapsibleTrigger>
                <CollapsibleContent>
                  <Lanes bench={state.bench} t={t} onChange={again} />
                </CollapsibleContent>
              </Collapsible>
            </>
          )}
        </div>
      </FlatProvider>
    )
  const n = counts(state, now)
  const badge: Partial<Record<DeskView, string>> = {
    waiting: String(n.waiting),
    open: n.atRisk > 0 ? `${n.open} · ${n.atRisk}!` : String(n.open),
    knowledge: String(n.kb),
  }
  const label: Record<DeskView, string> = {
    waiting: t(copy.waiting),
    open: t(copy.open),
    knowledge: t(copy.knowledge),
    lanes: t(copy.lanes),
    jobs: t(copy.jobs),
    trial: t(copy.trial),
  }

  return (
    <div className="flex flex-col gap-3 p-3" dir={isAr ? "rtl" : "ltr"}>
      <div role="tablist" aria-label={t(copy.title)} className="flex flex-wrap gap-1">
        {TABS.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={tab === v}
            onClick={() => setTab(v)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors",
              tab === v ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/70",
            )}
          >
            {label[v]}
            {badge[v] && <span dir="ltr" className={cn("tabular-nums text-xs", tab === v ? "text-background/70" : "text-muted-foreground")}>{badge[v]}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="max-h-[55vh] overflow-y-auto overscroll-contain">
        {tab === "waiting" && <Waiting cases={waitingCases(cases)} sends={state.sends} lang={lang} now={now} t={t} onChange={again} />}
        {tab === "open" && (
          <div className="flex flex-col gap-3">
            <CaseCards cases={openCases(cases)} lang={lang} view="open" now={now} t={t} empty={t(copy.noCases)} column />
            <Refresh t={t} onChange={again} />
          </div>
        )}
        {tab === "knowledge" && <Knowledge entries={state.kb.entries} t={t} onChange={again} />}
        {tab === "lanes" && <Lanes bench={state.bench} t={t} onChange={again} />}
        {tab === "jobs" && <Jobs runs={state.runs} groups={state.groups} now={now} isAr={isAr} t={t} onChange={again} />}
        {tab === "trial" && <Trial marking={state.toMark} lang={lang} now={now} t={t} onChange={again} />}
      </div>
    </div>
  )
}
