"use client"

// sales — one row above Going out, only for a computer whose person may send: a switch to stop it, and the last run or why
// it waits. Rust decides everything (runner.rs); this draws it.
import { useEffect, useState } from "react"

import { Switch } from "@/components/ui/switch"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine } from "../support/parts"
import { salesRunner, salesRunnerSet } from "./runner-actions"
import { holdCopy, runnerCopy } from "./runner-config"
import type { LastRun } from "./runner-types"
import { errorText } from "./show"
import { useLoad } from "./use-load"

export function RunnerRow({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { value, reload } = useLoad(salesRunner)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const id = setInterval(reload, 30_000)
    return () => clearInterval(id)
  }, [reload])
  if (!value?.allowed) return null

  const set = (on: boolean) => {
    setBusy(true)
    salesRunnerSet(on)
      .then(() => (setError(null), reload()))
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(false))
  }

  return (
    <div className="flex flex-col gap-1 font-sans text-sm">
      <div className="flex items-center justify-between gap-2">
        <span>{t(runnerCopy.title)}</span>
        <Switch checked={value.on} busy={busy} onCheckedChange={set} aria-label={t(runnerCopy.title)} />
      </div>
      <span className="text-muted-foreground text-xs">{value.on ? status(value.last, isAr) : t(runnerCopy.off)}</span>
      <ErrorLine error={error} />
    </div>
  )
}

function status(last: LastRun, isAr: boolean): string {
  const t = tr(isAr)
  const at = (ms: number) => new Date(ms).toLocaleString(isAr ? "ar" : "en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
  // A switch just turned back on still holds the old "switched off" until the next turn.
  if (last.held && last.held !== "switched_off") return `${t(runnerCopy.waiting)} ${t(holdCopy[last.held])}`
  if (last.startedAt === null) return t(runnerCopy.never)
  if (last.endedAt === null) return `${t(runnerCopy.running)} ${at(last.startedAt)}`
  const note = last.timedOut ? t(runnerCopy.timedOut) : last.exit === 0 ? "" : t(runnerCopy.failed)
  return [`${t(runnerCopy.lastRun)} ${at(last.endedAt)}`, note].filter(Boolean).join(" · ")
}
