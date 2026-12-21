"use client"

// sales — the switch of one lane under its facts in the Queue tab: a loop lane turns its network on and off and holds a small daily limit; a job lane
// runs, pauses and resumes; a lane with nothing behind it says so. Anything that starts sending asks a yes first; pausing and turning off never do.
import { useState } from "react"

import { Switch } from "@/components/ui/switch"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { Ask } from "./ask"
import { controlOf, dailyCapOf, jobKeyOf, loopOf, networkOn, parseCap, startsSending } from "./control-pure"
import type { JobSpec } from "./jobs"
import { LaneJobSwitch } from "./lane-job-switch"
import { switchCopy } from "./lane-switch-config"
import { Num } from "./parts"
import type { LaneRow } from "./types"
import { useLoopSwitch } from "./use-loop-switch"

export function LaneSwitch({ row, lang, jobs }: { row: LaneRow; lang: Locale; jobs: JobSpec[] }) {
  const t = tr(lang === "ar")
  const control = controlOf(row)
  if (!control) return <Muted className="text-xs">{t(switchCopy.none)}</Muted>
  const key = jobKeyOf(control)
  if (key) return <LaneJobSwitch jobKey={key} jobs={jobs} lang={lang} />
  const loop = loopOf(control)
  // A kind this app does not know is a lane with nothing it can switch.
  return loop ? <LoopLane at={{ brand: loop.brand, channel: loop.network }} lang={lang} /> : <Muted className="text-xs">{t(switchCopy.none)}</Muted>
}

function LoopLane({ at, lang }: { at: { brand: string; channel: string }; lang: Locale }) {
  const t = tr(lang === "ar")
  const s = useLoopSwitch()
  // What waits for a yes: a switch on, or a higher limit.
  const [ask, setAsk] = useState<{ title: string; text: string; go: () => void } | null>(null)
  const on = networkOn(s.doc, at.brand, at.channel)
  const cap = dailyCapOf(s.doc)
  const flip = (next: boolean) => {
    const go = () => void s.change("networks", next, at)
    if (startsSending(on, next)) setAsk({ title: t(switchCopy.askOn), text: t(switchCopy.askOnText), go })
    else go()
  }
  const setCap = (raw: string) => {
    const n = parseCap(raw)
    if (n === null || n === cap) return
    const go = () => void s.change("num:dailyCap", n)
    if (startsSending(cap, n)) setAsk({ title: t(switchCopy.askCap), text: t(switchCopy.askCapText), go })
    else go()
  }
  if (s.failed) return <Muted className="text-xs">{t(switchCopy.readFailed)}</Muted>
  if (s.loading) return <Muted className="text-xs">{t(switchCopy.loading)}</Muted>
  if (on === null) return <Muted className="text-xs">{t(switchCopy.notSet)}</Muted>
  const say = s.refusal ? ({ changed: switchCopy.changed, whatsapp_closed: switchCopy.whatsappClosed, forbidden: switchCopy.forbidden, cap: switchCopy.cap, other: switchCopy.failed } as const)[s.refusal] : null
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex min-w-0 items-center gap-3">
        <span className="min-w-0 flex-1">{t(switchCopy.sending)}</span>
        <label className="text-muted-foreground flex items-center gap-1.5">
          {t(switchCopy.limit)}
          {/* Keyed by the stored value: a change from elsewhere replaces what was typed. */}
          <input key={cap ?? "none"} type="number" inputMode="numeric" min={0} max={10} step={1} dir="ltr" defaultValue={cap ?? ""} disabled={s.busy || cap === null} onBlur={(e) => setCap(e.target.value)} onKeyDown={(e) => (e.stopPropagation(), e.key === "Enter" && setCap(e.currentTarget.value))} className="border-foreground/15 focus:border-foreground/40 h-7 w-14 rounded-md border bg-transparent px-2 text-center outline-none disabled:opacity-50" />
        </label>
        <Switch checked={on} busy={s.busy} aria-label={t(switchCopy.sending)} title={t(on ? switchCopy.on : switchCopy.off)} onCheckedChange={flip} />
        <Num className="text-muted-foreground w-9">{t(on ? switchCopy.on : switchCopy.off)}</Num>
      </div>
      {say ? (
        <p role="alert" className="text-destructive">
          {t(say)}
        </p>
      ) : s.saved ? (
        <p className="text-muted-foreground">{t(switchCopy.saved)}</p>
      ) : null}
      <Ask open={ask !== null} title={ask?.title ?? ""} text={ask?.text ?? ""} yes={t(switchCopy.yes)} no={t(switchCopy.no)} onYes={() => (ask?.go(), setAsk(null))} onNo={() => setAsk(null)} />
    </div>
  )
}
