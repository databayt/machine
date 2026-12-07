"use client"

// The long run of an issue: a quiet button that asks first, or the run's own state line with Stop or Resume.
import { useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { copy as longCopy } from "../long/config"
import { errorLine, nextPhase, progressText, runAction, runRef, runState, stateText, type Phase } from "../long/pure"
import type { LongRun } from "../long/types"

/** What the card's long-run line can do; each call resolves when kun has answered, and rejects with one line. */
export interface LongControl {
  /** The run for this card's issue, when there is one: its line replaces the "Go long" button. */
  run: LongRun | null
  /** The button is offered (kun answered, nothing is running for this issue). */
  offer: boolean
  /** A run was just started and has not shown up in kun's list yet: say so, offer nothing. */
  pending: boolean
  onStart: () => Promise<void>
  onStop: (n: number) => Promise<void>
  onResume: (n: number) => Promise<void>
}

const pill = "inline-flex min-h-8 items-center text-sm font-medium text-foreground outline-none focus-visible:underline focus-visible:underline-offset-4 disabled:opacity-50"

/** The long run on this card: a quiet button that asks first, or the run's own state line with Stop or Resume. */
export function LongBar({ lang, long }: { lang: Locale; long: LongControl }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [phase, setPhase] = useState<Phase>("idle")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setPhase((p) => nextPhase(p, "start"))
    setError(null)
    try {
      await long.onStart()
      setPhase((p) => nextPhase(p, "ok"))
    } catch (e) {
      setError(errorLine(e) || t(longCopy.failed))
      setPhase((p) => nextPhase(p, "fail"))
    }
  }

  async function change(job: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError(errorLine(e) || t(longCopy.failed))
    } finally {
      setBusy(false)
    }
  }

  const run = long.run
  if (run) {
    const state = runState(run)
    const action = runAction(state)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className="min-w-0 text-sm text-muted-foreground">
          <span dir="ltr">{runRef(run)}</span> · {t(longCopy.runLabel)} · {stateText(state, isAr)} · <span dir="ltr">{progressText(run)}</span>
        </p>
        {action && (
          <button
            type="button"
            className={pill}
            disabled={busy}
            onClick={() => void change(() => (action === "stop" ? long.onStop(run.n) : long.onResume(run.n)))}
          >
            {busy ? t(longCopy.working) : action === "stop" ? t(longCopy.stop) : t(longCopy.resume)}
          </button>
        )}
        {error && <p className="w-full text-sm text-destructive">{error}</p>}
      </div>
    )
  }
  if (long.pending)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t(longCopy.starting)}
      </p>
    )
  if (!long.offer) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {phase === "idle" || phase === "failed" ? (
        <button type="button" className={pill} onClick={() => setPhase((p) => nextPhase(p, "tap"))}>
          {t(longCopy.goLong)}
        </button>
      ) : phase === "confirm" ? (
        <>
          <p className="min-w-0 text-sm text-muted-foreground">{t(longCopy.confirm)}</p>
          <button type="button" className={pill} onClick={() => void start()}>
            {t(longCopy.start)}
          </button>
          <button type="button" className={cn(pill, "text-muted-foreground")} onClick={() => setPhase((p) => nextPhase(p, "cancel"))}>
            {t(longCopy.cancel)}
          </button>
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {t(longCopy.starting)}
        </p>
      )}
      {error && phase !== "starting" && <p className="w-full text-sm text-destructive">{error}</p>}
    </div>
  )
}
