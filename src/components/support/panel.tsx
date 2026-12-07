"use client"

// support — the Support place inside the chat box: the gear beside send (the Video department's pattern)
// opens this panel above the box. One row of tabs (Waiting, Open, Knowledge, Lanes, Run now, Trial), each
// with its count, over the view it names; the views are the place's own components.
import { useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { CaseCards, Refresh, Waiting } from "./cases"
import { copy } from "./config"
import { Knowledge } from "./kb"
import { Jobs, Lanes } from "./lanes"
import { Muted } from "./parts"
import { counts, openCases, waitingCases, type View } from "./pure"
import { Trial } from "./trial"
import { useSupport } from "./use-support"

const TABS: View[] = ["waiting", "open", "knowledge", "lanes", "jobs", "trial"]

export function SupportPanel({ lang }: { lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { state, failed, now, reload } = useSupport()
  const [tab, setTab] = useState<View>("waiting")
  const again = () => void reload()

  if (!state) return <div className="p-4"><Muted>{t(failed ? copy.failed : copy.loading)}</Muted></div>
  const cases = state.cases.cases
  const n = counts(state, now)
  const badge: Partial<Record<View, string>> = {
    waiting: String(n.waiting),
    open: n.atRisk > 0 ? `${n.open} · ${n.atRisk}!` : String(n.open),
    knowledge: String(n.kb),
  }
  const label: Record<View, string> = {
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
        {tab === "trial" && <Trial cases={cases} lang={lang} now={now} t={t} onChange={again} />}
      </div>
    </div>
  )
}
