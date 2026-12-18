"use client"

// permit — Allow / Always / Deny for one step: in the running turn, or in the corner when that chat is not on screen.
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { answer } from "./actions"
import { COPY } from "./config"
import { PlanReadCard, QuestionCard } from "./read-card"
import { drop, useOtherAsks, useTurnAsks } from "./store"
import type { Answer, Ask } from "./types"

function Card({ ask, isAr }: { ask: Ask; isAr: boolean }) {
  const t = COPY[isAr ? "ar" : "en"]
  const [busy, setBusy] = React.useState(false)
  const [gone, setGone] = React.useState(false)

  const deliver = async (go: () => Promise<boolean>) => {
    setBusy(true)
    const ok = await go().catch(() => false)
    if (ok) return drop(ask.id)
    setGone(true)
    setTimeout(() => drop(ask.id), 2500)
  }
  const send = (value: Answer) => deliver(() => answer(ask.id, value))

  if (!gone && ask.questions) return <QuestionCard ask={ask} isAr={isAr} send={deliver} />
  if (!gone && ask.plan !== null) return <PlanReadCard ask={ask} isAr={isAr} busy={busy} send={deliver} />

  return (
    <div role="group" aria-label={t.title} dir={isAr ? "rtl" : "ltr"} className="bg-background flex min-w-0 flex-col gap-3 rounded-2xl border p-4 text-sm">
      <p className="font-medium">
        {t.title} <bdi className="text-muted-foreground font-normal">{ask.tool}</bdi>
      </p>
      {ask.summary && ask.summary !== ask.detail && (
        <bdi dir="ltr" className="text-muted-foreground truncate font-mono text-xs">
          {ask.summary}
        </bdi>
      )}
      <pre dir="ltr" tabIndex={0} className="bg-foreground/5 max-h-48 overflow-auto rounded-lg p-3 text-start font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
        {ask.detail.split("\n").map((line, i) => (
          <span key={i} className={cn("block", line.startsWith("+") && "text-green-700 dark:text-green-400", line.startsWith("-") && "text-destructive")}>
            {line || " "}
          </span>
        ))}
      </pre>
      {gone ? (
        <p role="status" className="text-muted-foreground">
          {t.gone}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void send("allow")}>
            {t.allow}
          </Button>
          {ask.always && (
            <Button type="button" size="sm" variant="outline" disabled={busy} title={t.covers(ask.always)} onClick={() => void send("always")}>
              {t.always}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void send("deny")}>
            {t.deny}
          </Button>
        </div>
      )}
      {ask.always && !gone && (
        <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
          {t.covers("")}
          <bdi className="font-mono">{ask.always}</bdi>
        </p>
      )}
    </div>
  )
}

/** The questions of the turn that is running, under its rows. */
export function PermitInTurn({ job, isAr }: { job: string | null; isAr: boolean }) {
  const asks = useTurnAsks(job)
  return asks.map((a) => <Card key={a.id} ask={a} isAr={isAr} />)
}

/** The questions of a run whose chat is not on screen: without this they would wait unseen and end as a no. */
export function PermitElsewhere({ lang }: { lang: "en" | "ar" }) {
  const asks = useOtherAsks()
  if (!asks.length) return null
  return (
    <div className="fixed end-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 shadow-lg">
      {asks.slice(0, 3).map((a) => (
        <Card key={a.id} ask={a} isAr={lang === "ar"} />
      ))}
    </div>
  )
}
