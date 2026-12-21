"use client"

// sales — a job lane's hands in the Queue tab: its state, Run now, and Pause or Resume, through the same team-jobs route as the Jobs tab. Run now and
// Resume ask a yes first (the job's own confirm text when the settings give one); Pause never asks.
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted } from "../support/parts"
import { Ask } from "./ask"
import { jobVerbs } from "./control-pure"
import { type JobSpec, agoText } from "./jobs"
import { switchCopy } from "./lane-switch-config"
import { useSalesJobs, type Verb } from "./use-sales-jobs"

export function LaneJobSwitch({ jobKey, jobs, lang }: { jobKey: string; jobs: JobSpec[]; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const spec = jobs.find((j) => j.key === jobKey) ?? { key: jobKey, label: { en: jobKey, ar: jobKey }, confirm: null }
  const j = useSalesJobs([spec], lang)
  // Our own yes, for a verb the settings' confirm does not already ask about.
  const [ask, setAsk] = useState<Verb | null>(null)
  if (!j.inApp) return null
  const row = j.rows[0]
  if (!j.loaded || !row) return <Muted className="text-xs">{t(j.failed ? switchCopy.readFailed : switchCopy.loading)}</Muted>
  if (row.facts.state === "unknown") return <Muted className="text-xs">{t(switchCopy.jobUnknown)}</Muted>
  const verbs = jobVerbs(row.facts)
  const waiting = row.pending !== null
  // The settings' confirm text is asked by the hook itself, for Run; every other start asks here.
  const press = (verb: Verb) => (verb === "run" && spec.confirm ? j.request(jobKey, verb) : setAsk(verb))
  const askText = ask === "resume" ? [switchCopy.askResume, switchCopy.askResumeText] : [switchCopy.askRun, switchCopy.askRunText]
  const btn = "h-7 rounded-full px-3 text-xs"
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          {waiting ? t(switchCopy.waitingMac) : t(row.facts.paused ? switchCopy.paused : switchCopy.running)}
          <span className="text-muted-foreground">{agoText(row.facts.lastOk, j.now, isAr) ? ` · ${agoText(row.facts.lastOk, j.now, isAr)}` : ""}</span>
        </span>
        {verbs.run ? (
          <Button type="button" size="sm" variant="outline" className={btn} disabled={j.busy !== null || waiting} onClick={() => press("run")}>
            {t(switchCopy.run)}
          </Button>
        ) : null}
        {verbs.loop ? (
          <Button type="button" size="sm" variant="outline" className={btn} disabled={j.busy !== null || waiting} onClick={() => (verbs.loop === "pause" ? j.request(jobKey, "pause") : press("resume"))}>
            {t(verbs.loop === "pause" ? switchCopy.pause : switchCopy.resume)}
          </Button>
        ) : null}
      </div>
      <ErrorLine error={j.error} />
      <Ask open={ask !== null} title={t(askText[0])} text={t(askText[1])} yes={t(switchCopy.yes)} no={t(switchCopy.no)} onYes={() => (ask && j.request(jobKey, ask), setAsk(null))} onNo={() => setAsk(null)} />
      {/* The settings' own question, for Run. */}
      <Ask open={j.confirming !== null} title={t(switchCopy.askRun)} text={j.confirming?.text || t(switchCopy.askRunText)} yes={t(switchCopy.yes)} no={t(switchCopy.no)} onYes={j.confirmYes} onNo={j.confirmNo} />
    </div>
  )
}
