"use client"

// jobs — Settings → Jobs. `/jobs/` lists every scheduled job, worst first, grouped by where it runs; `?item=<key>` swaps in one job.
// Bare: no title, toolbar or tab row; the sidebar is the breadcrumb. Read in the client (static export).
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { ExternalLink } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { SkeletonText } from "@/components/atom/loading"
import { ErrorLine, Muted } from "@/components/atom/state"
import { StatusDot } from "@/components/atom/status"
import { AppScreen } from "@/components/template/app-screen"
import { useAction } from "@/lib/use-action"

import { Card, Field, Pill, type T } from "../support/parts"
import { jobsLog, jobsOpenIssue, jobsPause, jobsReschedule, jobsResume, jobsRun } from "./actions"
import { copy } from "./config"
import { JobsSkeleton } from "./loading"
import { canReschedule, countJobs, doneLine, groupJobs, itemHref, jobByKey, platformLabel, relative, summary, timeChange, toneOf, whenLine } from "./pure"
import type { Job } from "./types"
import { useJobs } from "./use-jobs"

export default function Jobs({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const item = useSearchParams().get("item")
  const { inApp, list, failed, now, reload } = useJobs()

  const error = failed ? t(copy.failed) : list && !list.available ? (list.error ?? t(copy.failed)) : null

  return (
    <AppScreen lang={lang} title={item ?? t(copy.title)} className={item ? undefined : "max-w-6xl"} inApp={inApp} data={list} error={error} loading={<JobsSkeleton item={item !== null} />}>
      {({ jobs }) => {
        if (item === null) return <JobList jobs={jobs} lang={lang} now={now} isAr={isAr} t={t} />
        const job = jobByKey(jobs, item)
        return job ? <JobDetail job={job} isAr={isAr} now={now} t={t} onChange={() => void reload()} /> : <Muted>{t(copy.notFound)}</Muted>
      }}
    </AppScreen>
  )
}

function JobList({ jobs, lang, now, isAr, t }: { jobs: Job[]; lang: Locale; now: number; isAr: boolean; t: T }) {
  const groups = groupJobs(jobs)
  return (
    <div className="flex flex-col gap-6">
      <Muted>{summary(countJobs(jobs), isAr)}</Muted>
      {groups.length === 0 && <Muted>{t(copy.none)}</Muted>}
      {groups.map((g) => (
        <section key={g.platform} aria-label={platformLabel(g.platform, isAr)} className="flex flex-col">
          <h2 className="text-muted-foreground mb-1 text-xs font-medium">{platformLabel(g.platform, isAr)}</h2>
          <ul className="flex flex-col">
            {g.jobs.map((j) => (
              <JobRow key={j.key} job={j} lang={lang} now={now} isAr={isAr} t={t} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function JobRow({ job, lang, now, isAr, t }: { job: Job; lang: Locale; now: number; isAr: boolean; t: T }) {
  const tone = toneOf(job)
  const when = whenLine(job, now, isAr)
  return (
    <li>
      <Link href={itemHref(lang, job.key)} className="flex min-w-0 items-start gap-3 py-2 no-underline outline-none focus-visible:ring-2 focus-visible:ring-foreground/40">
        <span className="mt-2"><StatusDot tone={tone} /></span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-baseline gap-2">
            <span dir="ltr" className="truncate text-start">{job.key}</span>
            {job.needsHuman && <span className="text-destructive shrink-0 text-xs">{t(copy.needsYou)}</span>}
          </span>
          {when && <span className="text-muted-foreground truncate text-xs">{when}</span>}
          {job.state !== "ok" && job.why && (
            <span dir="auto" className="text-muted-foreground line-clamp-1 text-xs">
              {job.why}
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

function JobDetail({ job, isAr, now, t, onChange }: { job: Job; isAr: boolean; now: number; t: T; onChange: () => void }) {
  const tone = toneOf(job)
  const stateWord = copy[job.state as keyof typeof copy]
  const act = useAction()
  const open = useAction()
  const [done, setDone] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const can = (a: string) => job.actions.includes(a)
  const [time, setTime] = useState(job.time ?? "")
  useEffect(() => setTime(job.time ?? ""), [job.time, job.key])
  const next = timeChange(job, time)

  const go = async (verb: "run" | "pause" | "resume" | "reschedule", f: (key: string) => Promise<void>) => {
    setConfirming(false)
    setDone(null)
    const r = await act.run(async () => {
      await f(job.key)
      return true
    })
    if (r) setDone(doneLine(verb, isAr))
    onChange()
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex min-w-0 items-center gap-2">
        <StatusDot tone={tone} />
        <span dir="ltr" className="truncate text-start font-medium">{job.key}</span>
        {stateWord && "en" in stateWord && <span className="text-muted-foreground shrink-0 text-xs">{t(stateWord)}</span>}
      </div>
      <Card>
        {job.purpose && <p dir="auto" className="text-sm">{job.purpose}</p>}
        {job.state !== "ok" && job.why && (
          <p dir="auto" className="text-muted-foreground text-sm">
            {job.why}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t(copy.platform)}>{platformLabel(job.platform, isAr)}</Field>
          <Field label={t(copy.repo)}><span dir="ltr">{job.repo || "—"}</span></Field>
          <Field label={t(copy.owner)}>{job.owner || "—"}</Field>
          <Field label={t(copy.schedule)}>{job.schedule || "—"}</Field>
          <Field label={t(copy.cron)}><span dir="ltr">{job.cron ?? "—"}</span></Field>
          <Field label={t(copy.next)}>{relative(job.next, now, isAr) || "—"}</Field>
          <Field label={t(copy.lastOk)}>{relative(job.lastOk, now, isAr) || t(copy.never)}</Field>
        </div>
        {job.issue && (
          <div className="flex flex-wrap items-center gap-2">
            <Pill disabled={open.busy} onClick={() => void open.run(() => jobsOpenIssue(job.issue!))}>
              <ExternalLink aria-hidden /> {t(copy.issue)}
            </Pill>
          </div>
        )}
        <ErrorLine error={open.error} />
      </Card>
      {job.platform === "cf" && <Muted>{t(copy.watchOnly)}</Muted>}
      {(can("run") || can("pause") || can("resume") || canReschedule(job)) && (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            {can("run") && (
              <Pill disabled={act.busy} onClick={() => void go("run", jobsRun)}>
                {t(copy.run)}
              </Pill>
            )}
            {can("resume") && (
              <Pill disabled={act.busy} onClick={() => void go("resume", jobsResume)}>
                {t(copy.resume)}
              </Pill>
            )}
            {can("pause") && !confirming && (
              <Pill variant="ghost" disabled={act.busy} onClick={() => setConfirming(true)}>
                {t(copy.pause)}
              </Pill>
            )}
          </div>
          {canReschedule(job) && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="job-time" className="text-muted-foreground text-sm">{t(copy.time)}</label>
              <input id="job-time" type="time" dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} disabled={act.busy} className="bg-background rounded-md border px-2 py-1 text-sm" />
              <Pill disabled={act.busy || !next} onClick={() => next && void go("reschedule", (k) => jobsReschedule(k, next))}>
                {t(copy.setTime)}
              </Pill>
            </div>
          )}
          {confirming && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">{t(copy.confirmPause)}</span>
              <Pill disabled={act.busy} onClick={() => void go("pause", jobsPause)}>
                {t(copy.yes)}
              </Pill>
              <Pill variant="ghost" onClick={() => setConfirming(false)}>
                {t(copy.cancel)}
              </Pill>
            </div>
          )}
          {act.busy && <Muted className="text-xs">{t(copy.working)}</Muted>}
          {done && !act.busy && !act.error && <Muted className="text-xs">{done}</Muted>}
          <ErrorLine error={act.error} />
        </Card>
      )}
      {can("log") && <LogTail jobKey={job.key} t={t} />}
    </div>
  )
}

/** The job's last 80 log lines, read when the job opens and again on Refresh. */
function LogTail({ jobKey, t }: { jobKey: string; t: T }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const read = useCallback(async () => {
    try {
      setText(await jobsLog(jobKey, 80))
      setError(false)
    } catch {
      setError(true)
    }
  }, [jobKey])
  useEffect(() => {
    setText(null)
    void read()
  }, [read])
  return (
    <Card>
      <span className="text-muted-foreground text-sm">{t(copy.log)}</span>
      {error ? (
        <Muted>{t(copy.logFailed)}</Muted>
      ) : text === null ? (
        <SkeletonText lines={6} />
      ) : text.trim() === "" ? (
        <Muted>{t(copy.noLog)}</Muted>
      ) : (
        <pre dir="ltr" className="bg-muted/40 max-h-96 overflow-auto rounded-lg p-3 text-start font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
          {text}
        </pre>
      )}
    </Card>
  )
}
