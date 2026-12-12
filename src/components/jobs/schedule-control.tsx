"use client"

// jobs — how one job is scheduled: Auto, At a time or Every N hours. A select, the one input that mode needs, Save.
import { useEffect, useState } from "react"

import { NativeSelect } from "@/components/ui/native-select"

import { Muted, Pill, type T } from "../support/parts"
import { copy } from "./config"
import { modesOf, relative, scheduleLine, validMode, type Mode } from "./pure"
import type { Job } from "./types"

const LABEL = { auto: copy.modeAuto, time: copy.modeTime, interval: copy.modeInterval } as const
const input = "bg-background rounded-md border px-2 py-1 text-sm"

/** The mode a row sits in now: its own, else time when it has a daily time, else the first one it offers. */
const current = (j: Job, modes: Mode[]): Mode => (j.mode && modes.includes(j.mode as Mode) ? (j.mode as Mode) : j.time && modes.includes("time") ? "time" : modes[0])
const valueOf = (j: Job, mode: Mode): string => (mode === "time" ? (j.at ?? j.time ?? "") : mode === "interval" ? String(j.every ?? "") : "")

export function ScheduleControl({ job, isAr, now, t, busy, onSave }: { job: Job; isAr: boolean; now: number; t: T; busy: boolean; onSave: (mode: Mode, value?: string) => void }) {
  const modes = modesOf(job)
  const [mode, setMode] = useState<Mode>(modes.length ? current(job, modes) : "time")
  const [value, setValue] = useState(valueOf(job, mode))
  useEffect(() => {
    const m = modes.length ? current(job, modes) : "time"
    setMode(m)
    setValue(valueOf(job, m))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.key, job.mode, job.at, job.time, job.every])
  if (modes.length === 0) return null

  const line = scheduleLine(job, isAr)
  const lastRun = relative(job.lastRun, now, isAr)
  const arg = mode === "auto" ? undefined : value
  const pick = (m: Mode) => {
    setMode(m)
    setValue(valueOf(job, m))
  }
  return (
    <div className="flex flex-col gap-2">
      {line && <span className="text-sm">{line}</span>}
      {job.mode === "auto" && lastRun && <Muted className="text-xs">{`${t(copy.lastRun)}: ${lastRun}`}</Muted>}
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect size="sm" aria-label={t(copy.scheduleLabel)} value={mode} disabled={busy} onChange={(e) => pick(e.target.value as Mode)}>
          {modes.map((m) => (
            <option key={m} value={m}>{t(LABEL[m])}</option>
          ))}
        </NativeSelect>
        {mode === "time" && <input type="time" dir="ltr" aria-label={t(copy.time)} value={value} onChange={(e) => setValue(e.target.value)} disabled={busy} className={input} />}
        {mode === "interval" && <input type="number" min={1} max={24} step={1} dir="ltr" aria-label={t(copy.hours)} value={value} onChange={(e) => setValue(e.target.value)} disabled={busy} className={`${input} w-20`} />}
        <Pill disabled={busy || !validMode(mode, arg)} onClick={() => onSave(mode, arg)}>
          {t(copy.saveMode)}
        </Pill>
      </div>
    </div>
  )
}
