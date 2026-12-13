"use client"

// sales — the Sales Jobs tab in the Social Queue's pattern: Sync, one job per slide, "config jobs" for the whole list
// (jobs-manager.tsx), a slide opens its job. Other departments keep the flat rows (jobs-view.tsx).
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { Origin } from "../social/morph-content"
import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { slideCopy } from "./config-queue"
import { JobSlide } from "./job-card"
import { JobDialog, JobsManager } from "./jobs-manager"
import { SyncButton } from "./jobs-view"
import type { JobSpec } from "./jobs"
import { SlideRow } from "./slide-row"
import { useSalesJobs } from "./use-sales-jobs"

export function SalesJobSlides({ jobs, lang }: { jobs: JobSpec[]; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const j = useSalesJobs(jobs, lang)
  const [manage, setManage] = useState<{ from?: Origin } | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)

  if (!j.inApp) return null
  if (!j.loaded) return <Muted>{t(j.failed ? copy.jobsFailed : copy.loading)}</Muted>
  const opened = openKey ? (j.rows.find((r) => r.spec.key === openKey) ?? null) : null
  return (
    <div className="flex flex-col gap-2">
      <SyncButton j={j} t={t} />
      <ErrorLine error={j.error} />
      {j.rows.length === 0 ? (
        <Muted>{t(copy.jobsNone)}</Muted>
      ) : (
        <SlideRow
          items={j.rows}
          keyOf={(r) => r.spec.key}
          isAr={isAr}
          label={t(slideCopy.jobs)}
          link={t(slideCopy.configJobs)}
          onLink={(from) => setManage({ from })}
          render={(r) => <JobSlide row={r} j={j} t={t} isAr={isAr} onOpen={() => setOpenKey(r.spec.key)} />}
        />
      )}
      {manage ? <JobsManager j={j} t={t} isAr={isAr} from={manage.from} onClose={() => setManage(null)} /> : null}
      {opened ? <JobDialog row={opened} j={j} t={t} isAr={isAr} onClose={() => setOpenKey(null)} /> : null}
    </div>
  )
}
