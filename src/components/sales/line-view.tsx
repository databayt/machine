"use client"

// sales — Outreach > Line: whether the line sends, its daily cap and quiet hours, and the waves that are stopped. Bare: no title, the
// gear's tab is the name. Every control asks a yes first; Rust keeps the line current, and a change shows the line as it is after.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Input } from "@/components/ui/input"

import { Dot, ErrorLine, Muted, Pill } from "../support/parts"
import { lineCopy } from "./config"
import { MAX_CAP, parseCap, quietText, toggleOf } from "./line-pure"
import { useLineAsk } from "./line-ask"
import { LoopNumbers } from "./loop-numbers"
import { Num } from "./parts"
import { useLine } from "./use-line"

export function LineView({ lang, repo = "hogwarts" }: { lang: Locale; /** The repo picked under the card: the loop's numbers are its brand's. */ repo?: string }) {
  const t = tr(lang === "ar")
  const { inApp, line, error, act } = useLine()
  const ask = useLineAsk(act, lang)
  const [cap, setCap] = useState<string | null>(null)
  if (!inApp) return null
  if (!line) return <Muted>{t(error ? lineCopy.failed : lineCopy.loading)}</Muted>
  const typed = cap ?? String(line.dailyCap)
  const parsed = parseCap(typed)
  const changed = cap !== null && parsed !== null && parsed !== line.dailyCap
  const quiet = quietText(line)
  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      <ErrorLine error={ask.error ?? error} />
      <div className="flex min-w-0 items-center gap-2">
        <Dot tone={line.paused ? "run" : "ok"} />
        <span className="me-auto font-medium">{t(line.paused ? lineCopy.paused : lineCopy.sending)}</span>
        {line.paused ? null : (
          <Pill disabled={ask.busy} onClick={() => ask.request(toggleOf(line))}>
            {t(lineCopy.pause)}
          </Pill>
        )}
      </div>
      {line.paused ? <Muted>{t(lineCopy.closed)}</Muted> : null}
      <div className="flex min-w-0 items-center gap-2">
        <label htmlFor="line-cap" className="text-muted-foreground me-auto text-xs">
          {t(lineCopy.dailyCap)}
        </label>
        <Input
          id="line-cap"
          inputMode="numeric"
          dir="ltr"
          value={typed}
          max={MAX_CAP}
          aria-invalid={cap !== null && parsed === null}
          onChange={(e) => setCap(e.target.value)}
          onKeyDown={(e) => {
            // Inside the chat box's form, Enter would send the form: it sets the cap instead.
            if (e.key !== "Enter") return
            e.preventDefault()
            if (changed && parsed !== null) ask.request({ action: "setCap", cap: parsed })
          }}
          className="h-8 w-24 text-center"
        />
        <Pill
          disabled={ask.busy || !changed}
          onClick={() => {
            if (parsed !== null) ask.request({ action: "setCap", cap: parsed })
            setCap(null)
          }}
        >
          {t(lineCopy.setCap)}
        </Pill>
      </div>
      {cap !== null && parsed === null ? <span className="text-destructive text-xs">{t(lineCopy.badCap)}</span> : null}
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
        <span>{t(lineCopy.sentToday)}</span>
        <Num>
          {line.sentToday} / {line.dailyCap}
        </Num>
      </div>
      {quiet ? (
        <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs" title={line.tz}>
          <span>{t(lineCopy.quiet)}</span>
          <Num>{quiet}</Num>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{t(lineCopy.stopped)}</span>
        {line.stoppedWaves.length === 0 ? (
          <Muted className="text-xs">{t(lineCopy.noneStopped)}</Muted>
        ) : (
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {line.stoppedWaves.map((w) => (
              <li key={w} className="flex min-w-0 items-center justify-between gap-2 py-1.5">
                <Num className="truncate">{w}</Num>
                <Pill disabled={ask.busy} onClick={() => ask.request({ action: "startWave", wave: w })}>
                  {t(lineCopy.start)}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </div>
      <LoopNumbers key={repo} repo={repo} t={t} />
      {ask.node}
    </div>
  )
}
