"use client"

import type { Locale } from "@/components/local/config"

import { CardGrid, NavCard } from "../shell/cards"
import { OpenInMachine } from "../shell/content"
import { APP_STAGES } from "../apps/registry"
import { settingsChildren, stageCounts } from "../shell/nav"
import { getProfile } from "../profile/actions"
import { useEffect, useState } from "react"
import { PageShell, Section } from "../shell/page"
import Link from "next/link"

import { cn } from "@/lib/utils"
import { readinessBootstrapLine, readinessState } from "./actions"
import { copy, doctorCopy, fill, pick, wizard } from "./config"
import Concierge from "./concierge"
import { Messages, SetupButton, button, quiet } from "./parts"
import { levelShort, levelText } from "./level"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import type { GateView, StepView } from "./types"
import { needsWork, stageList, useReadiness } from "./use-readiness"

/**
 * `/settings/` (and `/setup/`) — Settings, which holds Setup: the readiness card first (percent, the
 * line, Install everything / Check / Update / Heal with agent), the doctor, then one grid: the Settings
 * pages, Plugins, and the readiness stages.
 */
export default function Overview({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const r = useReadiness(isAr)
  const { view, steps, removed } = r
  const [engine, setEngine] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [line, setLine] = useState("")
  const noCatalog = !!view && !view.catalogFound
  const { load, doctor } = r

  useEffect(() => {
    if (r.inApp && noCatalog) readinessBootstrapLine().then(setLine).catch(() => setLine(""))
  }, [r.inApp, noCatalog])

  // After "Set up this computer": look for kun's catalog every 5 seconds (30 minutes at most); when it
  // lands, run the doctor and let the page re-render with the real overview.
  useEffect(() => {
    if (!waiting) return
    const until = Date.now() + 30 * 60_000
    let live = true
    const timer = setInterval(async () => {
      if (Date.now() > until) return setWaiting(false)
      const v = await readinessState().catch(() => null)
      if (!live || !v?.catalogFound) return
      setWaiting(false)
      await load().catch(() => null)
      void doctor()
    }, 5000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [waiting, load, doctor])

  useEffect(() => {
    if (!r.inApp) return
    getProfile()
      .then((p) => setEngine(!p || p.access.engine))
      .catch(() => setEngine(false))
  }, [r.inApp])

  if (r.inApp === null) return null
  if (r.inApp === false)
    return (
      <PageShell title={t(settingsTitle)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const pct = Math.round(r.percent ?? 0)
  const failing = steps.filter((s) => !removed.includes(s.id) && (s.status === "fail" || s.status === "blocked" || s.status === "human"))
  const counts = stageCounts(steps)
  const summary = !view
    ? ""
    : !view.hasState
      ? t(wizard.neverRun)
      : failing.length === 0
        ? t(wizard.ready)
        : failing.length === 1
          ? t(wizard.needWorkOne)
          : fill(wizard.needWork, isAr, failing.length)

  return (
    <PageShell title={t(settingsTitle)}>
      {view && !view.catalogFound ? (
        <>
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-background p-4">
            <p className="text-sm text-muted-foreground">{t(copy.noCatalog)}</p>
            <SetupButton isAr={isAr} onStarted={() => setWaiting(true)} />
            {line && (
              <>
                <p className="text-sm text-muted-foreground">{t(copy.setUpManual)}</p>
                <code className="max-w-full select-all overflow-auto rounded-xl bg-muted p-3 font-mono text-xs" dir="ltr">
                  {line}
                </code>
              </>
            )}
          </div>
          <CardGrid>
            {settingsChildren(true, engine).map((c) => (
              <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} hint={t(c.hint)} />
            ))}
          </CardGrid>
        </>
      ) : (
        <>
          <Concierge lang={lang} r={r} />
          {/* The readiness card, on taxonomy's pricing card: the work on one side, the big number on the other. */}
          <div className="grid items-start gap-6 rounded-2xl bg-background p-6 md:grid-cols-[1fr_200px] md:gap-10">
            <div className="grid gap-4">
              <h3 className="text-xl font-semibold">{r.auto ? t(wizard.finishing) : summary}</h3>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full rounded-full bg-foreground transition-all" style={{ width: `${pct}%` }} />
              </div>
              {r.progress && (
                <p className="truncate text-sm text-muted-foreground" dir="ltr">
                  {r.progress}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button className={quiet} disabled={r.busy} onClick={() => r.run("check")}>
                  {t(wizard.check)}
                </button>
                <button className={quiet} disabled={r.busy} onClick={() => r.run("maintain")}>
                  {t(wizard.update)}
                </button>
                <button
                  className={quiet}
                  disabled={r.busy || failing.length === 0}
                  onClick={() => r.heal(failing.map((s) => s.id))}
                >
                  {t(wizard.heal)}
                </button>
                {(r.running === "check" || r.running === "complete" || r.running === "maintain") && (
                  <button className={quiet} onClick={() => r.cancel()}>
                    {t(wizard.cancel)}
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-4 text-center">
              <div>
                <p className="text-7xl font-bold tabular-nums" dir="ltr">
                  {view?.hasState === false ? "–" : `${pct}%`}
                </p>
                <p className="text-sm font-medium text-muted-foreground">{t(readinessLabel)}</p>
              </div>
              <button className={cn(button, "justify-center")} disabled={r.busy} onClick={() => r.run("complete")}>
                {t(wizard.installAll)}
              </button>
            </div>
          </div>

          {/* The second row: the doctor on one half, the four Settings pages people need most on the other. */}
          {/* Both halves share one height: the doctor stays short (its list opens in a dialog), the four cards stretch to it. */}
          <div className="grid gap-3 lg:grid-cols-2">
            {view?.gate && (
              <DoctorCard lang={lang} gate={view.gate} steps={steps} busy={r.busy} running={r.running} onRun={r.doctor} onFix={r.doctorFix} />
            )}
            <ul className="grid gap-3 sm:grid-cols-2 sm:grid-rows-2">
              {settingsChildren(true, engine)
                .filter((c) => TOP.includes(c.id))
                .map((c) => (
                  <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} hint={t(c.hint)} />
                ))}
            </ul>
          </div>

          <Messages error={r.error} notice={r.notice} isAr={isAr} />

          <CardGrid>
            {settingsChildren(true, engine)
              .filter((c) => !TOP.includes(c.id))
              .map((c) => (
                <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} hint={t(c.hint)} />
              ))}
            {/* No card for what has its own tab: apps live in Plugins, repos in Root. */}
            {stageList(view).filter((s) => !APP_STAGES.includes(s.id) && !TABBED.includes(s.id)).map((s) => {
              const c = counts[s.id] ?? { done: 0, total: 0 }
              const inStage = steps.filter((x) => x.stage === s.id && !removed.includes(x.id))
              const human = inStage.filter((x) => x.status === "human").length
              const toInstall = inStage.filter((x) => x.status === "fail" || x.status === "blocked").length
              const unchecked = inStage.length > 0 && inStage.every((x) => x.status === "pending")
              const hint = unchecked
                ? t(wizard.hintNotChecked)
                : [human ? fill(wizard.hintNeedYou, isAr, human) : "", toInstall ? fill(wizard.hintToInstall, isAr, toInstall) : ""]
                    .filter(Boolean)
                    .join(" · ") || (inStage.some((x) => needsWork(x.status)) ? "" : t(wizard.hintDone))
              return (
                <NavCard
                  key={s.id}
                  href={`/${lang}/setup/?stage=${encodeURIComponent(s.id)}`}
                  name={pick(s.title ?? undefined, isAr, s.id)}
                  hint={hint}
                  state={`${c.done}/${c.total}`}
                />
              )
            })}
          </CardGrid>

          {r.agentText && (
            <Section title={t(wizard.agentOut)}>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-2xl bg-background p-4 font-mono text-xs" dir="ltr">
                {r.agentText}
              </pre>
            </Section>
          )}
        </>
      )}
    </PageShell>
  )
}

const settingsTitle = { en: "Settings", ar: "الإعدادات" }
const readinessLabel = { en: "Ready", ar: "جاهز" }
const showMore = { en: "Show more", ar: "اعرض المزيد" }
/** Missing steps listed in the doctor card itself; more open in a dialog. */
const PREVIEW = 3

/** The Settings pages shown beside the doctor (the rest stay in the grid below). */
const TOP = ["general", "model", "agents", "config"]

/** Readiness stages that have their own tab in the sidebar, so no card here. */
const TABBED = ["repos"]

/** Where a step lives: Plugins owns the app stages, Setup the rest. */
export function stepHref(lang: string, step: { id: string; stage: string } | undefined, id: string): string {
  if (step && APP_STAGES.includes(step.stage)) return `/${lang}/plugins/?item=${encodeURIComponent(id)}`
  const stage = step?.stage
  return stage ? `/${lang}/setup/?stage=${encodeURIComponent(stage)}&step=${encodeURIComponent(id)}` : `/${lang}/setup/`
}

/** The doctor's level with its words and dot, then the failing steps (core first, then extras), each linking to its page. */
function DoctorCard({
  lang,
  gate,
  steps,
  busy,
  running,
  onRun,
  onFix,
}: {
  lang: Locale
  gate: GateView
  steps: StepView[]
  busy: boolean
  running: string | null
  onRun: () => void
  onFix: () => void
}) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const [open, setOpen] = useState(false)
  const n = gate.failing.length
  // The count alone ("2 extras missing", "Ready"): the verdict words are dropped (Abdout, 2026-12-02).
  const title = levelShort(gate, isAr)
  const hint = gate.level === "unknown" ? t(doctorCopy.checkingHint) : gate.level === "green" ? t(doctorCopy.readyHint) : gate.level === "orange" ? t(doctorCopy.orangeHint) : t(doctorCopy.leftHint)
  const tag = (id: string) => (gate.coreFailing.includes(id) ? t(doctorCopy.core) : t(doctorCopy.extra))
  const row = (id: string) => {
    const step = steps.find((s) => s.id === id)
    return (
      <li key={id} className="flex items-center justify-between gap-3 py-2">
        <Link href={stepHref(lang, step, id)} onClick={() => setOpen(false)} className="min-w-0 truncate underline-offset-4 hover:underline">
          {step ? pick(step.title, isAr, id) : id}
        </Link>
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {step?.status === "human" && <span className="text-amber-600">{t(doctorCopy.needsYou)}</span>}
          {tag(id)}
        </span>
      </li>
    )
  }
  return (
    <div className="flex h-full flex-col rounded-2xl bg-background p-4" data-gate={gate.level}>
      <p className={cn("text-xl font-semibold", levelText[gate.level])}>{title}</p>
      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{hint}</p>
      {/* The first few missing steps in the card; the rest behind Show more. */}
      {n > 0 && <ul className="mt-3 divide-y divide-border text-sm">{gate.failing.slice(0, PREVIEW).map(row)}</ul>}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {n > 0 && (
          <button className={button} disabled={busy} onClick={onFix}>
            {running === "doctorFix" ? t(doctorCopy.fixing) : t(doctorCopy.fix)}
          </button>
        )}
        <button className={quiet} disabled={busy} onClick={onRun}>
          {running === "doctor" ? t(doctorCopy.checking) : t(doctorCopy.run)}
        </button>
        {n > PREVIEW && (
          <button className={quiet} onClick={() => setOpen(true)}>
            {t(showMore)} <span dir="ltr" className="tabular-nums">({n - PREVIEW})</span>
          </button>
        )}
      </div>

      {/* The failing steps (core first, then extras), each linking to its page: the detail behind the card. */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir={isAr ? "rtl" : "ltr"}>
          <DialogTitle className={levelText[gate.level]}>{title}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">{hint}</DialogDescription>
          <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto text-sm">
            {gate.failing.map(row)}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  )
}
