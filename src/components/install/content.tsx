"use client"

// Install — a fresh computer installs itself. A checklist, one line for the person's turn, a prompt counter,
// and on failure the reason with Retry. Bare screen: no title, no toolbar. The sign-in page (a native webview)
// is laid over the box under the "your turn" line, only while a person must act.
import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { readinessBootstrap, readinessBootstrapLine, readinessState } from "../readiness/actions"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { useNativeSlot } from "../web/slot"
import { installCancel, installStart, installState, installTaskPlace, onInstallEvent, type InstallSnapshot } from "./actions"
import { copy, stageLine, stepNames } from "./config"
import { fraction, rows, shouldAutoStart, TOUCH_TARGET } from "./pure"

export default function Install({ lang }: { lang: Locale }) {
  const inApp = useInMachine()
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const router = useRouter()
  const [snap, setSnap] = useState<InstallSnapshot | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const started = useRef(false)

  const refresh = useCallback(() => installState().then(setSnap).catch(() => {}), [])

  useEffect(() => {
    if (!inApp) return
    let off: (() => void) | undefined
    let live = true
    void refresh()
    onInstallEvent(() => void refresh()).then((f) => (live ? (off = f) : f()))
    return () => {
      live = false
      off?.()
    }
  }, [inApp, refresh])

  // Starts itself once when nothing has run and the catalog is missing.
  useEffect(() => {
    if (started.current || !snap) return
    readinessState()
      .then((v) => {
        if (started.current || !shouldAutoStart(snap, !!v?.catalogFound)) return
        started.current = true
        return installStart().then(refresh)
      })
      .catch(() => {})
  }, [snap, refresh])

  // Done: Setup takes over (the readiness first run started itself in Rust).
  useEffect(() => {
    if (snap?.stage !== "done") return
    const id = setTimeout(() => router.replace(`/${lang}/settings/`), 1200)
    return () => clearTimeout(id)
  }, [snap?.stage, router, lang])

  const retry = () => {
    started.current = true
    void installStart().then(refresh)
  }
  const terminal = async () => {
    await installCancel()
    const out = await readinessBootstrap().catch(() => null)
    setLine(out?.command ?? (await readinessBootstrapLine().catch(() => "")) ?? null)
  }

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  const s = snap
  const yourTurn = !!s?.task
  const headline = s ? stageLine(s.stage) : null

  return (
    <PageShell title={t(copy.title)}>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5" dir={isAr ? "rtl" : "ltr"}>
        <p className="text-muted-foreground">{t(copy.lead)}</p>

        {s && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-foreground transition-all" style={{ width: `${Math.round(fraction(s) * 100)}%` }} />
          </div>
        )}

        {headline && s?.stage !== "failed" && <p className="text-lg font-medium">{t(copy[headline])}</p>}
        {s?.label && s.stage === "bootstrap" && <p className="text-sm text-muted-foreground" dir="auto">{s.label}</p>}

        {s?.code && (
          <div className="flex flex-col gap-1 rounded-2xl bg-muted p-4">
            <span className="text-sm text-muted-foreground">{t(copy.code)}</span>
            <span dir="ltr" className="font-mono text-3xl font-semibold tracking-widest">{s.code}</span>
            <span className="text-sm text-muted-foreground">{t(copy.codeHelp)}</span>
          </div>
        )}

        {yourTurn && <YourTurn lang={lang} detail={s?.task?.detail || ""} />}

        {s && s.items.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {rows(s).map((r) => (
              <li key={r.id} className="flex items-baseline gap-2 text-[15px]">
                <span aria-hidden className={cn("w-4 text-center", r.state === "ok" ? "text-foreground" : "text-muted-foreground")}>{r.state === "ok" ? "✓" : "–"}</span>
                <span>{stepNames[r.id] ? t(stepNames[r.id]) : r.id}</span>
                {r.state === "fail" && <span className="text-sm text-muted-foreground">{t(copy.skipped)}</span>}
              </li>
            ))}
          </ul>
        )}

        {s && s.touches > 0 && (
          <p className="text-sm text-muted-foreground">
            {t(copy.touches)}: <span dir="ltr">{s.touches}/{TOUCH_TARGET}</span>
          </p>
        )}

        {s?.stage === "failed" && (
          <div className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
            <p className="font-medium">{t(copy.failed)}</p>
            <p className="text-sm" dir="auto">{s.failure}</p>
            <div className="flex gap-2">
              <button type="button" onClick={retry} className="h-10 rounded-full bg-foreground px-5 text-sm font-medium text-background">{t(copy.retry)}</button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-sm">
          {s?.running && (
            <button type="button" onClick={() => void installCancel().then(refresh)} className="text-muted-foreground underline underline-offset-4">{t(copy.cancel)}</button>
          )}
          {s?.stage !== "done" && (
            <button type="button" onClick={() => void terminal()} className="text-muted-foreground underline underline-offset-4">{t(copy.terminal)}</button>
          )}
        </div>
        {line && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">{t(copy.terminalLine)}</span>
            <code dir="ltr" className="rounded-xl bg-muted p-3 font-mono text-xs break-all">{line}</code>
          </div>
        )}
      </div>
    </PageShell>
  )
}

/** The one line for the person, and the box the sign-in page is laid over. */
function YourTurn({ lang, detail }: { lang: Locale; detail: string }) {
  const isAr = lang === "ar"
  const { slot } = useNativeSlot(installTaskPlace)
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium">
        {isAr ? copy.yourTurn.ar : copy.yourTurn.en}: <span className="font-normal" dir="auto">{detail || (isAr ? copy.yourTurnFallback.ar : copy.yourTurnFallback.en)}</span>
      </p>
      <div ref={slot} className="h-[420px] w-full overflow-hidden rounded-2xl border bg-background" />
    </div>
  )
}
