"use client"

import type { Locale } from "@/components/local/config"

import { CardGrid, NavCard } from "../shell/cards"
import { OpenInMachine } from "../shell/content"
import { APP_STAGES } from "../apps/registry"
import { settingsChildren, stageCounts } from "../shell/nav"
import { useOwnSpace } from "../space/actions"
import { ownSettings } from "../space/pure"
import { getProfile } from "../profile/actions"
import { useEffect, useRef, useState } from "react"
import { PageShell, Section } from "../shell/page"
import { useRouter } from "next/navigation"

import { useVisibleInterval } from "@/lib/use-visible-interval"
import { readinessBootstrapLine, readinessState } from "./actions"
import { copy, fill, pick, wizard } from "./config"
import Concierge from "./concierge"
import { isRunning } from "./fix-pure"
import { startFix, stopFix, useFix } from "./fix-store"
import { SetupHeadSkeleton, SetupSkeleton } from "./loading"
import { Messages, SetupButton, button, quiet } from "./parts"
import { readyWords } from "./level"
import { DoctorCard } from "./doctor-card"
import { needsWork, stageList, useReadiness } from "./use-readiness"

/**
 * `/settings/` (and `/setup/`) — Settings, which holds Setup: one readiness card first (the big percent,
 * the line, "Your turn", then Fix everything / Check / Update), the doctor's list, then one grid: the
 * Settings pages, Plugins, and the readiness stages.
 */
export default function Overview({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const r = useReadiness(isAr)
  const router = useRouter()
  // "Fix everything" runs outside this page and is watched in the chat.
  const phase = useFix().phase
  const fixing = isRunning(phase)
  const fixInChat = () => {
    startFix()
    router.push(`/${lang}/?setup=1`)
  }
  const { view, steps, removed } = r
  const [engine, setEngine] = useState(false)
  const own = useOwnSpace() === true
  const [waiting, setWaiting] = useState(false)
  const [line, setLine] = useState("")
  const noCatalog = !!view && !view.catalogFound
  const { load, doctor } = r
  const waitTick = useRef<(() => Promise<void> | void) | null>(null)

  useEffect(() => {
    if (r.inApp && noCatalog) readinessBootstrapLine().then(setLine).catch(() => setLine(""))
  }, [r.inApp, noCatalog])

  // After "Set up this computer": look for kun's catalog every 5 seconds (30 minutes at most); when it
  // lands, run the doctor and let the page re-render with the real overview.
  useEffect(() => {
    if (!waiting) return
    const until = Date.now() + 30 * 60_000
    let live = true
    waitTick.current = async () => {
      if (Date.now() > until) return setWaiting(false)
      const v = await readinessState().catch(() => null)
      if (!live || !v?.catalogFound) return
      setWaiting(false)
      await load().catch(() => null)
      void doctor()
    }
    return () => {
      live = false
      waitTick.current = null
    }
  }, [waiting, load, doctor])
  useVisibleInterval(() => void waitTick.current?.(), waiting ? 5000 : null)

  useEffect(() => {
    if (!r.inApp) return
    getProfile()
      .then((p) => setEngine(!p || p.access.engine))
      .catch(() => setEngine(false))
  }, [r.inApp])

  if (r.inApp === null) return <PageShell title={t(settingsTitle)}><SetupSkeleton /></PageShell>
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
      : readyWords(failing.length, steps.filter((s) => !removed.includes(s.id) && s.status === "pending").length, isAr)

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
            {ownSettings(settingsChildren(true, engine), own).map((c) => (
              <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} hint={t(c.hint)} />
            ))}
          </CardGrid>
        </>
      ) : (
        <>
          {/* One readiness card: the big number first, then "Your turn" (the one step only this person can
              finish), then the actions. Fix everything escalates: install, the doctor's fixes, then an agent. */}
          <div className="flex flex-col gap-5 rounded-2xl bg-background p-6">
            {!view && !r.error ? <SetupHeadSkeleton /> : (
              <div className="flex items-center gap-6">
                <p className="shrink-0 text-7xl font-bold tabular-nums" dir="ltr">
                  {!view || view.hasState === false ? "–" : `${pct}%`}
                </p>
                <div className="min-w-0">
                  <h3 className="text-xl font-semibold">{r.auto ? t(wizard.finishing) : summary}</h3>
                  {r.progress && (
                    <p className="mt-1 truncate text-sm text-muted-foreground" dir="auto">
                      {r.progress}
                    </p>
                  )}
                </div>
              </div>
            )}
            <div className="border-t border-border pt-5 empty:hidden">
              <Concierge lang={lang} r={r} />
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border pt-5">
              <button className={button} disabled={r.busy} onClick={fixInChat}>
                {t(wizard.fixAll)}
              </button>
              <button className={quiet} disabled={r.busy || fixing} onClick={() => r.checkAll()}>
                {t(wizard.check)}
              </button>
              <button className={quiet} disabled={r.busy || fixing} onClick={() => r.run("maintain")}>
                {t(wizard.update)}
              </button>
              {fixing && phase !== "agent" && (
                <button className={quiet} onClick={stopFix}>
                  {t(wizard.cancel)}
                </button>
              )}
              {(r.running === "check" || r.running === "complete" || r.running === "maintain" || r.running === "doctor") && (
                <button className={quiet} onClick={() => r.cancel()}>
                  {t(wizard.cancel)}
                </button>
              )}
            </div>
          </div>

          {/* The second row: the doctor on one half, the four Settings pages people need most on the other. */}
          {/* Both halves share one height: the doctor stays short (its list opens in a dialog), the four cards stretch to it. */}
          <div className="grid gap-3 lg:grid-cols-2">
            {view?.gate && (
              <DoctorCard lang={lang} gate={view.gate} steps={steps} />
            )}
            <ul className="grid gap-3 sm:grid-cols-2 sm:grid-rows-2">
              {ownSettings(settingsChildren(true, engine), own)
                .filter((c) => TOP.includes(c.id))
                .map((c) => (
                  <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} hint={t(c.hint)} />
                ))}
            </ul>
          </div>

          <Messages error={r.error} notice={r.notice} isAr={isAr} />

          <CardGrid>
            {ownSettings(settingsChildren(true, engine), own)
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
/** The Settings pages shown beside the doctor (the rest stay in the grid below). */
const TOP = ["general", "model", "agents", "config"]

/** Readiness stages that have their own tab in the sidebar, so no card here. */
const TABBED = ["repos"]
