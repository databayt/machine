"use client"

// server — "Server mode" in Settings → General: one switch, how long the screen stays lit, an optional lock-screen note,
// one status line, and a separate switch for taking tasks while the screen is dark. Content only: no title, toolbar or links.
// Every answer that is unknown or failed reads as the safe side: not applied, runner off and disabled.
import { useCallback, useEffect, useState } from "react"

import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { loadSettings } from "../settings/actions"
import { runnerSet, runnerStatus, serverApply, serverChoose, serverRollback, serverStatus } from "./actions"
import { copy } from "./config"
import { MINUTES, minutesOr, runnerView, serverState, statusLine, type Minutes } from "./pure"
import type { RunnerStatus, ServerStatus } from "./types"

type Busy = "server" | "minutes" | "note" | "runner" | null

export default function ServerSection({ isAr }: { isAr: boolean }) {
  const t = tr(isAr)
  // undefined while loading; null when it could not be read (shown as not applied).
  const [status, setStatus] = useState<ServerStatus | null | undefined>(undefined)
  const [runner, setRunner] = useState<RunnerStatus | null | undefined>(undefined)
  const [minutes, setMinutes] = useState<Minutes>(10)
  const [message, setMessage] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    serverStatus().then((s) => live && setStatus(s))
    runnerStatus().then((r) => live && setRunner(r))
    loadSettings()
      .then((s) => {
        if (!live || !s?.server) return
        setMinutes(minutesOr(s.server.minutes))
        setMessage(s.server.message)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  /** Runs one change with the controls held; a rejection is one readable line, and the page re-reads what is true. */
  const run = useCallback(async (what: Exclude<Busy, null>, action: () => Promise<void>) => {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(String(e))
      setStatus(await serverStatus())
    } finally {
      setBusy(null)
    }
  }, [])

  const applied = status?.applied === true
  const state = serverState(status)
  const view = runnerView(runner)

  const toggle = (on: boolean) =>
    run("server", async () => setStatus(on ? await serverApply(minutes, message) : await serverRollback()))

  // While it is on, a new time or note applies again; while it is off it is only remembered.
  const choose = (nextMinutes: Minutes, nextMessage: boolean, what: "minutes" | "note") =>
    run(what, async () => {
      if (applied) setStatus(await serverApply(nextMinutes, nextMessage))
      else await serverChoose(nextMinutes, nextMessage)
      setMinutes(nextMinutes)
      setMessage(nextMessage)
    })

  const takeTasks = (on: boolean) => run("runner", async () => setRunner(await runnerSet(on)))

  const locked = busy !== null
  const waiting = busy === "server" || busy === "minutes" || busy === "note"

  return (
    <section dir={isAr ? "rtl" : "ltr"} className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">{t(copy.title)}</span>
          <p className="text-muted-foreground max-w-xl text-sm" aria-live="polite">
            {status === undefined ? "" : statusLine(status, isAr)}
          </p>
          {waiting && <p className="text-muted-foreground text-sm">{t(copy.waiting)}</p>}
        </div>
        {(state === "off" || state === "on" || state === "on-idle") && (
          <Switch checked={applied} busy={busy === "server"} disabled={locked} onCheckedChange={(on) => void toggle(on)} aria-label={t(copy.title)} />
        )}
      </div>

      {(state === "off" || state === "on" || state === "on-idle") && (
        <>
          <fieldset className="flex flex-col gap-2" disabled={locked}>
            <legend className="text-muted-foreground mb-1 text-xs">{t(copy.darkAfter)}</legend>
            <div role="group" aria-label={t(copy.darkAfter)} className="flex flex-wrap gap-2">
              {MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={minutes === m}
                  disabled={locked}
                  onClick={() => minutes !== m && void choose(m, message, "minutes")}
                  className={cn(
                    "rounded-full px-3 py-1 text-sm transition-colors duration-150 disabled:opacity-50",
                    minutes === m ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span dir="ltr" className="tabular-nums">
                    {m}
                  </span>{" "}
                  {t(copy.minShort)}
                </button>
              ))}
            </div>
          </fieldset>

          {status?.canMessage && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm">{t(copy.note)}</span>
              <Switch checked={message} busy={busy === "note"} disabled={locked} onCheckedChange={(on) => void choose(minutes, on, "note")} aria-label={t(copy.note)} />
            </div>
          )}

          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-medium">{t(copy.takeTasks)}</span>
              <p className="text-muted-foreground max-w-xl text-sm">{t(copy.takeTasksHint)}</p>
              {view.old && <p className="text-muted-foreground text-sm">{t(copy.runnerOld)}</p>}
            </div>
            <Switch
              checked={view.checked}
              busy={busy === "runner"}
              disabled={view.disabled || locked}
              onCheckedChange={(on) => void takeTasks(on)}
              aria-label={t(copy.takeTasks)}
            />
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </section>
  )
}
