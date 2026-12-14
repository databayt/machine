"use client"

// setup — "Fix everything" as a chat: what the run is doing above, and docked below it the one thing only the
// person can do (the same "Your turn" card as Settings, with its pages inside the app). The run itself lives in
// fix-store, so leaving this screen never stops it.
import { useEffect, useMemo } from "react"
import Link from "next/link"

import type { Locale } from "@/components/local/config"

import { OpenInMachine } from "../shell/content"
import { chatCopy } from "./chat-config"
import Concierge from "./concierge"
import { pick, wizard } from "./config"
import { fixedCount, isRunning, type FixPhase } from "./fix-pure"
import { startFix, stopFix, useFix } from "./fix-store"
import { Mark, button, quiet, word } from "./parts"
import { needsWork } from "./stage-status"
import { useReadiness, type Readiness } from "./use-readiness"

type Text = { en: string; ar: string }

export default function SetupChat({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = (k: Text) => (isAr ? k.ar : k.en)
  const own = useReadiness(isAr)
  const fix = useFix()
  const running = isRunning(fix.phase)

  const { load } = own
  useEffect(() => {
    if (own.inApp) void load().catch(() => null)
  }, [fix.version, own.inApp, load])

  // The run's statuses lie over the view only while it runs: afterwards a later check must be able to tick a card.
  const steps = useMemo(
    () => (running ? own.steps.map((s) => (fix.steps[s.id] ? { ...s, status: fix.steps[s.id]!.status, detail: fix.steps[s.id]!.detail || s.detail } : s)) : own.steps),
    [running, own.steps, fix.steps],
  )
  // While the run holds the lock the card must not start checks of its own.
  const r: Readiness = { ...own, steps, running: running ? "complete" : own.running }

  if (own.inApp === null) return null
  if (!own.inApp) return <OpenInMachine lang={lang} />

  const title = (id: string) => pick(steps.find((s) => s.id === id)?.title, isAr, id)
  const open = steps.filter((s) => !own.removed.includes(s.id) && needsWork(s.status))
  const statusNow = (id: string) => steps.find((s) => s.id === id)?.status
  const fixed = fixedCount(fix, statusNow)
  const percent = Math.round(own.percent ?? 0)
  const ended: Partial<Record<FixPhase, string>> = {
    done: open.length ? t(chatCopy.done).replace("{n}", String(open.length)) : t(chatCopy.doneAll),
    stopped: t(chatCopy.stopped),
    failed: t(chatCopy.failed),
  }
  const phaseLine = fix.phase === "install" || fix.phase === "doctor" || fix.phase === "agent" ? t(chatCopy[fix.phase]) : ended[fix.phase]
  const prompt = t(chatCopy.askPrompt).replace("{steps}", open.slice(0, 12).map((s) => title(s.id)).join(isAr ? "، " : ", "))

  return (
    <div className="flex h-full flex-col overflow-x-clip" dir={isAr ? "rtl" : "ltr"}>
      {/* Reversed, so the newest line stays in sight as lines arrive and as the card below grows. */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain">
        <div className="mx-auto mb-auto flex w-full max-w-3xl shrink-0 flex-col gap-4 px-6 pb-4 pt-20 lg:px-10 lg:pt-24">
          <p className="self-end rounded-3xl bg-muted px-4 py-2">{t(chatCopy.asked)}</p>
          <p>{t(chatCopy.intro)}</p>

          <div className="flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-foreground transition-all" style={{ width: `${percent}%` }} />
            </div>
            <span dir="ltr" className="text-sm font-medium tabular-nums">
              {percent}%
            </span>
          </div>

          {phaseLine && (
            <p className="font-medium" role="status">
              {phaseLine}
              {running && <span className="animate-pulse"> …</span>}
            </p>
          )}
          {running && fix.progress && (
            <p className="truncate text-sm text-muted-foreground" dir="auto">
              {fix.progress}
            </p>
          )}

          {fix.listed.length > 0 && (
            <ul className="flex flex-col gap-1.5 text-sm">
              {fix.listed.map((id) => (
                <li key={id} className="flex items-baseline gap-2">
                  <Mark status={statusNow(id) ?? fix.steps[id]!.status} />
                  <span className="min-w-0">{title(id)}</span>
                  <span className="ms-auto shrink-0 text-muted-foreground">{word(statusNow(id) ?? fix.steps[id]!.status, isAr)}</span>
                </li>
              ))}
            </ul>
          )}
          {fixed > 0 && <p className="text-sm text-muted-foreground">{t(chatCopy.fixedCount).replace("{n}", String(fixed))}</p>}

          {fix.agent && (
            <details open={fix.phase === "agent"} className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">{t(wizard.agentOut)}</summary>
              <p className="mt-2 whitespace-pre-wrap break-words" dir="auto">
                {fix.agent}
              </p>
            </details>
          )}
          {[...fix.errors, ...(own.error ? [own.error] : [])].map((e) => (
            <p key={e} className="text-sm text-destructive" dir="auto">
              {e}
            </p>
          ))}
          {own.notice && (
            <p className="text-sm text-muted-foreground" dir="auto">
              {own.notice}
            </p>
          )}
        </div>
      </div>

      {/* Docked, never scrolled: a sign-in page is a native view laid over its box and would not follow a scroll. */}
      <div className="mx-auto w-full max-w-3xl px-6 pb-[max(env(safe-area-inset-bottom),20px)] [--page-box:min(420px,42dvh)] lg:px-10 lg:pb-8">
        <div className="rounded-3xl border border-border bg-background p-4 empty:hidden">
          <Concierge lang={lang} r={r} />
        </div>
        {running && <p className="mt-2 text-sm text-muted-foreground">{t(chatCopy.later)}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {/* The repair agent cannot be interrupted from here, so Stop is offered only for the installer. */}
          {fix.phase === "agent" ? null : running ? (
            <button className={quiet} onClick={stopFix}>
              {t(chatCopy.stop)}
            </button>
          ) : (
            <button className={button} disabled={own.busy} onClick={startFix}>
              {t(chatCopy.again)}
            </button>
          )}
          {!running && open.length > 0 && (
            <Link className={quiet} href={`/${lang}/?prompt=${encodeURIComponent(prompt)}`}>
              {t(chatCopy.ask)}
            </Link>
          )}
          <Link className={quiet} href={`/${lang}/settings/`}>
            {t(chatCopy.settings)}
          </Link>
        </div>
      </div>
    </div>
  )
}
