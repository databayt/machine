"use client"

// Install — a fresh computer installs itself. A checklist, one line for the person's turn, a prompt counter,
// and on failure the reason with Retry. Bare screen: no title, no toolbar. The sign-in page (a native webview)
// is laid over the box under the "your turn" line, only while a person must act.
import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { useTerminalFix } from "../terminal/use-fix"
import { readinessBootstrap, readinessBootstrapLine, readinessState } from "../setup/actions"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { copy as space } from "../space/config"
import { useNativeSlot } from "../brainstorm/slot"
import { openExternal } from "../brainstorm/actions"
import { installCancel, installStart, installState, installTaskPlace, onInstallEvent, type InstallSnapshot, type Pick } from "./actions"
import { aiNames, copy, picks, stageLine, stepNames } from "./config"
import { InstallSkeleton } from "./loading"
import { fraction, needsPick, PICKS, readyBrains, rows, shouldAutoStart, TOUCH_TARGET } from "./pure"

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

  // Carries on by itself once when a restart cut a run short (the answer is saved).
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
  const choose = (pick: Pick) => {
    started.current = true
    void installStart(pick).then(refresh)
  }
  const [catalogFound, setCatalogFound] = useState<boolean | null>(null)
  useEffect(() => {
    if (!inApp) return
    readinessState()
      .then((v) => setCatalogFound(!!v?.catalogFound))
      .catch(() => setCatalogFound(false))
  }, [inApp, snap?.stage])
  const openFix = useTerminalFix()
  const terminal = async () => {
    await installCancel()
    const out = await readinessBootstrap().catch(() => null)
    // The installer runs in the Terminal tab; only if that cannot open is the line shown to copy.
    if (out?.command && (await openFix("bootstrap").then(() => true, () => false))) return
    setLine(out?.command ?? (await readinessBootstrapLine().catch(() => "")) ?? null)
  }

  if (inApp === null)
    return (
      <PageShell title={t(copy.title)}>
        <InstallSkeleton />
      </PageShell>
    )
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  const s = snap
  const headline = s ? stageLine(s.stage) : null
  if (s && catalogFound === false && needsPick(s, false) && !started.current)
    return (
      <PageShell title={t(copy.pickTitle)}>
        <PickScreen lang={lang} onPick={choose} />
      </PageShell>
    )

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
        {s?.label && s.stage !== "done" && s.stage !== "failed" && <p className="text-sm text-muted-foreground" dir="auto">{s.label}</p>}

        {s && readyBrains(s).map((d) => (
          <p key={d} className="text-sm">
            <span aria-hidden>✓ </span>
            {t(copy.brainReady)}: <span className="font-medium">{aiNames[d] ? t(aiNames[d]) : d}</span>
          </p>
        ))}

        {s?.code && <CodeCard lang={lang} title={t(copy.code)} help={t(copy.codeHelp)} code={s.code} url="https://github.com/login/device" />}

        {s?.auth && (
          <CodeCard lang={lang} title={t(copy.signIn)} help={t(copy.signInHelp)} code={s.auth.code} url={s.auth.url} />
        )}

        {s?.tasks.map((task) =>
          task.state === "your-turn" ? (
            <YourTurn key={task.id} lang={lang} id={task.id} detail={task.detail} />
          ) : (
            <p key={task.id} className="text-sm text-muted-foreground" dir="auto">{task.detail}</p>
          ),
        )}

        {s && s.items.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {rows(s).map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
                <span aria-hidden className={cn("w-4 text-center", r.state === "ok" || r.state === "fixed" ? "text-foreground" : "text-muted-foreground")}>{r.state === "ok" || r.state === "fixed" ? "✓" : r.state === "fixing" ? "…" : "–"}</span>
                <span>{stepNames[r.id] ? t(stepNames[r.id]) : r.id}</span>
                {r.state === "fixing" && <span className="text-sm text-muted-foreground">{t(copy.fixing)}</span>}
                {r.state === "fixed" && <span className="text-sm text-muted-foreground">{t(copy.fixed)}</span>}
                {r.state === "fail" && <span className="text-sm text-muted-foreground">{t(copy.skipped)}</span>}
                {r.state === "fail" && r.message && <span className="basis-full ps-6 text-xs text-muted-foreground" dir="auto">{r.message}</span>}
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
function YourTurn({ lang, id, detail }: { lang: Locale; id: string; detail: string }) {
  const isAr = lang === "ar"
  const open = useCallback((rect: Parameters<typeof installTaskPlace>[1]) => installTaskPlace(id, rect), [id])
  const { slot } = useNativeSlot(open)
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium">
        {isAr ? copy.yourTurn.ar : copy.yourTurn.en}: <span className="font-normal" dir="auto">{detail || (isAr ? copy.yourTurnFallback.ar : copy.yourTurnFallback.en)}</span>
      </p>
      <div ref={slot} className="h-[420px] w-full overflow-hidden rounded-2xl border bg-background" />
    </div>
  )
}

/** A sign-in code and link, big, with Copy: always shown, so a page that will not load never strands the person. */
function CodeCard({ lang, title, help, code, url }: { lang: Locale; title: string; help: string; code: string | null; url: string }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const [copied, setCopied] = useState<string | null>(null)
  const put = (what: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what)
      setTimeout(() => setCopied(null), 1500)
    })
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
      <span className="text-sm text-muted-foreground">{title}</span>
      {code && (
        <div className="flex items-center justify-between gap-3">
          <span dir="ltr" className="font-mono text-3xl font-semibold tracking-widest">{code}</span>
          <button type="button" onClick={() => put("code", code)} className="h-9 rounded-full bg-foreground px-4 text-sm font-medium text-background">
            {copied === "code" ? t(copy.copied) : t(copy.copy)}
          </button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <span dir="ltr" className="min-w-0 truncate font-mono text-sm" title={url}>{url}</span>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => put("url", url)} className="h-9 rounded-full border px-4 text-sm">
            {copied === "url" ? t(copy.copied) : t(copy.copy)}
          </button>
          <button type="button" onClick={() => void openExternal(url)} className="h-9 rounded-full border px-4 text-sm">{t(copy.openLink)}</button>
        </div>
      </div>
      <span className="text-sm text-muted-foreground">{help}</span>
    </div>
  )
}

/** "Which AI do you use?": four big choices, one plain line under each. */
function PickScreen({ lang, onPick }: { lang: Locale; onPick: (p: Pick) => void }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5" dir={isAr ? "rtl" : "ltr"}>
      <h1 className="text-2xl font-semibold">{t(copy.pickTitle)}</h1>
      <p className="text-muted-foreground">{t(copy.pickLead)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {PICKS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPick(p)}
            className="flex min-h-28 flex-col items-start gap-2 rounded-2xl bg-background p-5 text-start transition hover:ring-2 hover:ring-foreground focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="text-xl font-semibold">{t(picks[p].name)}</span>
            <span className="text-sm text-muted-foreground">{t(picks[p].line)}</span>
          </button>
        ))}
      </div>
      <Link href={`/${lang}/space/`} className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline">
        {t(space.fromInstall)}
      </Link>
    </div>
  )
}
