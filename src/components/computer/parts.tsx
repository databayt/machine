"use client"

// computer — the parts of Settings > Computer below the switch.
import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import type { Grant, LogLine, Planner } from "../dive/types"
import { diveAsk, diveOpen, diveStop } from "./actions"
import { copy, PANES, PHASES, PLANNERS } from "./config"
import { tone, when } from "./pure"

export function AskBox({ isAr, ready }: { isAr: boolean; ready: boolean }) {
  const t = tr(isAr)
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const ask = async () => {
    setError(null)
    try {
      await diveAsk(text)
      setText("")
    } catch (e) {
      setError(String(e))
    }
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) void ask()
      }}
    >
      <div className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t(copy.tryHint)} disabled={!ready} aria-label={t(copy.tryIt)} />
        <Button type="submit" disabled={!ready || !text.trim()}>
          {t(copy.send)}
        </Button>
        <Button type="button" variant="outline" onClick={() => void diveStop()}>
          {t(copy.stop)}
        </Button>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </form>
  )
}

export function Permissions({ isAr, grants }: { isAr: boolean; grants: Grant[] }) {
  const t = tr(isAr)
  if (grants.length === 0) return <p className="text-muted-foreground text-sm">{t(copy.noPermissions)}</p>
  return (
    <ul className="flex flex-col gap-2">
      {grants.map((g) => (
        <li key={g.pane} className="bg-background flex items-center justify-between gap-3 rounded-xl px-4 py-2.5">
          <span className="text-sm">{t(PANES[g.pane])}</span>
          <span className="flex items-center gap-2">
            <Badge variant={g.granted === false ? "destructive" : "secondary"}>{t(g.granted === null ? copy.onFirstUse : g.granted ? copy.granted : copy.missing)}</Badge>
            <Button type="button" size="sm" variant="ghost" onClick={() => void diveOpen(g.pane).catch(() => {})}>
              {t(copy.open)}
            </Button>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Apps({ isAr, apps, busy, onForget }: { isAr: boolean; apps: string[]; busy: boolean; onForget: (app: string | null) => void }) {
  const t = tr(isAr)
  if (apps.length === 0) return <p className="text-muted-foreground text-sm">{t(copy.appsNone)}</p>
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {apps.map((a) => (
          <li key={a} className="bg-background flex items-center justify-between gap-3 rounded-xl px-4 py-2.5">
            <span className="text-sm" dir="auto">
              {a}
            </span>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onForget(a)}>
              {t(copy.forget)}
            </Button>
          </li>
        ))}
      </ul>
      {apps.length > 1 && (
        <Button type="button" size="sm" variant="outline" className="self-start" disabled={busy} onClick={() => onForget(null)}>
          {t(copy.forgetAll)}
        </Button>
      )}
    </div>
  )
}

export function Activity({ isAr, log }: { isAr: boolean; log: LogLine[] }) {
  const t = tr(isAr)
  if (log.length === 0) return <p className="text-muted-foreground text-sm">{t(copy.activityNone)}</p>
  const now = Date.now()
  return (
    <ul className="flex flex-col gap-1.5">
      {log.map((l) => (
        <li key={l.request} className="flex items-baseline gap-3 text-sm">
          <span className="text-muted-foreground w-28 shrink-0 tabular-nums">{when(l.at, now, isAr)}</span>
          <span className={cn("shrink-0", { "text-emerald-600": tone(l.phase) === "good", "text-destructive": tone(l.phase) === "bad", "text-muted-foreground": tone(l.phase) === "muted" })}>{t(PHASES[l.phase])}</span>
          <span className="min-w-0 truncate" dir="auto" title={l.text}>
            {l.text}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Planners({ isAr, chosen, offered, busy, onChoose }: { isAr: boolean; chosen: Planner; offered: Planner[]; busy: boolean; onChoose: (p: Planner) => void }) {
  const t = tr(isAr)
  return (
    <div role="radiogroup" aria-label={t(copy.planner)} className="flex flex-col gap-2">
      {offered.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={p === chosen}
          disabled={busy}
          onClick={() => p !== chosen && onChoose(p)}
          className={cn("bg-background flex flex-col gap-1 rounded-xl border px-4 py-2.5 text-start", p === chosen ? "border-foreground" : "border-transparent")}
        >
          <span className="text-sm font-medium">{t(PLANNERS[p].name)}</span>
          <span className="text-muted-foreground text-sm">{t(PLANNERS[p].about)}</span>
        </button>
      ))}
    </div>
  )
}
