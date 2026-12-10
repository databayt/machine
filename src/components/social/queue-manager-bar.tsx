"use client"

// social — the queue manager's action bar: what can be done to the selected posts. Delete asks once; Spread (a start, an interval),
// Move to date and a single post's date and time each open their one small form; Archive sends scheduled posts back to the drafts.
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { plannedLocal } from "./pure"
import type { Manager } from "./use-queue-manager"

type Panel = null | "spread" | "date" | "time" | "delete"

export function QueueManagerBar({ m, isAr, onEdit }: { m: Manager; isAr: boolean; onEdit: () => void }) {
  const t = tr(isAr)
  const [panel, setPanel] = useState<Panel>(m.ask ? "delete" : null)
  useEffect(() => {
    if (m.ask) setPanel("delete")
  }, [m.ask])
  const one = m.chosen.length === 1 ? (m.chosen[0] ?? null) : null
  const [from, setFrom] = useState(() => plannedLocal(one?.when) || "")
  const [every, setEvery] = useState(1)
  const [unit, setUnit] = useState<"hours" | "days">("days")
  const [day, setDay] = useState("")
  const n = String(m.chosen.length)
  const open = (p: Panel) => setPanel((cur) => (cur === p ? null : p))
  const done = (go: Promise<unknown>) => void go.then(() => setPanel(null))
  const btn = (p: Panel, label: string, hint?: string) => (
    <Button type="button" size="sm" variant={panel === p ? "default" : "outline"} disabled={m.busy} title={hint} onClick={() => open(p)}>
      {label}
    </Button>
  )
  return (
    <div className="bg-muted/50 flex flex-col gap-2 rounded-xl p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground me-1 text-xs">{t(copy.selectedN).replace("{n}", n)}</span>
        {one ? (
          <Button type="button" size="sm" variant="outline" disabled={m.busy} onClick={onEdit}>
            {t(copy.editPost)}
          </Button>
        ) : null}
        {btn("spread", t(copy.spread))}
        {btn("date", t(copy.toDate))}
        {one ? btn("time", t(copy.setTime)) : null}
        <Button type="button" size="sm" variant="outline" disabled={m.busy} title={t(copy.archiveHint)} onClick={() => void m.archive()}>
          {t(copy.archive)}
        </Button>
        {btn("delete", t(copy.del))}
        <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={m.clear}>
          {t(copy.clearSel)}
        </Button>
      </div>
      {panel === "spread" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1.5">
            {t(copy.spreadFrom)}
            <Input type="datetime-local" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-auto" />
          </label>
          <label className="flex items-center gap-1.5">
            {t(copy.every)}
            <Input type="number" min={1} dir="ltr" value={every} onChange={(e) => setEvery(Number(e.target.value))} className="h-8 w-16" />
          </label>
          <select aria-label={t(copy.every)} value={unit} onChange={(e) => setUnit(e.target.value as "hours" | "days")} className="border-input bg-background h-8 rounded-md border px-2 text-sm">
            <option value="hours">{t(copy.hours)}</option>
            <option value="days">{t(copy.days)}</option>
          </select>
          <Button type="button" size="sm" disabled={m.busy || !from} onClick={() => done(m.spread(from, every, unit))}>
            {t(copy.apply)}
          </Button>
        </div>
      ) : null}
      {panel === "date" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Input type="date" dir="ltr" value={day} onChange={(e) => setDay(e.target.value)} className="h-8 w-auto" aria-label={t(copy.toDate)} />
          <Button type="button" size="sm" disabled={m.busy || !day} onClick={() => done(m.toDate(day))}>
            {t(copy.apply)}
          </Button>
        </div>
      ) : null}
      {panel === "time" && one ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Input type="datetime-local" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-auto" aria-label={t(copy.setTime)} />
          <Button type="button" size="sm" disabled={m.busy || !from} onClick={() => done(m.setTime(one, from))}>
            {t(copy.saveTime)}
          </Button>
        </div>
      ) : null}
      {panel === "delete" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t(copy.delConfirm).replace("{n}", n)}</span>
          <Button type="button" size="sm" variant="destructive" disabled={m.busy} onClick={() => done(m.remove(m.chosen.map((x) => x.key)))}>
            {t(copy.del)}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setPanel(null)}>
            {t(copy.cancel)}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
