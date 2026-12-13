"use client"

// support — the desk's front: the «يجاوب لوحده» switch, the live queue (new · thinking · waiting · sent · follow-up · done) and the
// week's answers by outcome. Bare, like the other views: no title row, toolbar or links.
import { useCallback, useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import type { Copy } from "../chat/config"
import { autoStatus, setAuto, supportRollup } from "./actions"
import { CaseCards } from "./cases"
import { copy } from "./config"
import { ErrorLine, Muted, Pill, useAction, type T } from "./parts"
import { QUEUES, autoState, queueColumns, queueTotal, type AutoState } from "./view"
import type { AutoStatus, Case, Rollup } from "./types"

const AUTO_TEXT: Record<AutoState, Copy> = {
  live: copy.autoLive,
  shadow: copy.autoShadow,
  "pack-off": copy.autoPackOff,
  off: copy.autoOff,
  unknown: copy.autoUnknown,
}

/** «يجاوب لوحده»: whether the loop answers the school group by itself, and whether it really sends (live) or only decides (shadow). */
export function AutoSwitch({ t }: { t: T }) {
  const [status, setStatus] = useState<AutoStatus | null>(null)
  const act = useAction()
  useEffect(() => {
    let live = true
    void autoStatus().then((s) => live && setStatus(s))
    return () => {
      live = false
    }
  }, [])
  const state = autoState(status)
  const flip = () =>
    void act.run(async () => {
      setStatus(await setAuto(!status?.on))
    })
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-sm">{t(copy.autoLabel)}</span>
          <Muted className="text-xs">{t(AUTO_TEXT[state])}</Muted>
        </div>
        {status && (
          <Pill disabled={act.busy} onClick={flip}>
            {status.on ? t(copy.autoTurnOff) : t(copy.autoTurnOn)}
          </Pill>
        )}
      </div>
      <ErrorLine error={act.error} />
    </div>
  )
}

/** The six columns. A narrow window stacks them; each column is one card per row, with why it waits as a small word. */
export function Queue({ cases, lang, now, t }: { cases: Case[]; lang: Locale; now: number; t: T }) {
  const cols = queueColumns(cases)
  if (queueTotal(cols) === 0 && cols.done.length === 0) return <Muted>{t(copy.noCases)}</Muted>
  return (
    <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {QUEUES.map((q) => (
        <section key={q} aria-label={t(copy.queues[q])} className="flex min-w-0 flex-col gap-2">
          <h2 className="text-muted-foreground flex items-baseline justify-between text-sm font-normal">
            <span>{t(copy.queues[q])}</span>
            <span dir="ltr" className="tabular-nums">
              {cols[q].length}
            </span>
          </h2>
          <CaseCards cases={cols[q]} lang={lang} view="open" now={now} t={t} empty={t(copy.queueEmpty)} column />
        </section>
      ))}
    </div>
  )
}

/** This week's answers counted by outcome; one quiet line when there are none. */
export function WeekRollup({ t, reload }: { t: T; reload: number }) {
  const [rollup, setRollup] = useState<Rollup | null>(null)
  const load = useCallback(() => void supportRollup().then(setRollup), [])
  useEffect(load, [load, reload])
  if (!rollup) return null
  return (
    <div className="flex w-full flex-col gap-1">
      <span className="text-muted-foreground text-sm">{t(copy.rollupTitle)}</span>
      {rollup.outcomes.length === 0 ? (
        <Muted className="text-xs">{t(copy.rollupNone)}</Muted>
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {rollup.outcomes.map((o) => (
            <li key={o.outcome} className="text-sm">
              <span dir="auto">{o.outcome}</span>{" "}
              <span dir="ltr" className="text-muted-foreground tabular-nums">
                {o.n}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
