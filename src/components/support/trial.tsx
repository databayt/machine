"use client"

// support — the Trial view: the weeks the loop scored and the gate the trial must pass. Read from scorecard.json; "Compute" has the loop write it.
import { useCallback, useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { computeScorecard, emptyScorecard, scorecard } from "./actions"
import { CaseCards } from "./cases"
import { copy } from "./config"
import { Card, Dot, ErrorLine, Field, Muted, Pill, RowList, useAction, type T } from "./parts"
import { THRESHOLDS, gateChecks, minutes, percent, toMark, weeksNewestFirst, type GateKey } from "./pure"
import type { Case, Gate, Scorecard, Week } from "./types"

const shown = (key: GateKey, v: number | null, isAr: boolean): string =>
  v === null ? "—" : key === "closedShare" || key === "qualityShare" ? percent(v) : key === "medianFirstReplyMin" ? minutes(v, isAr) : String(v)

const limit = (key: GateKey, t: T, isAr: boolean): string => {
  const v = THRESHOLDS[key]
  if (key === "privacyIncidents") return `${t(copy.exactly)} ${v}`
  if (key === "medianFirstReplyMin") return `${t(copy.under)} ${minutes(v, isAr)}`
  return `${t(copy.atLeast)} ${percent(v)}`
}

function GateBlock({ gate, t, isAr }: { gate: Gate | null; t: T; isAr: boolean }) {
  const checks = gate ? gateChecks(gate) : []
  const tone = !gate ? "none" : gate.pass ? "ok" : "fail"
  return (
    <Card>
      <div className="flex items-center gap-2">
        <Dot tone={tone} />
        <span className="font-medium">
          {t(copy.gate)} · {!gate ? t(copy.gateNone) : gate.pass ? t(copy.gatePass) : t(copy.gateFail)}
        </span>
      </div>
      {gate && (
        <ul className="flex flex-col gap-2">
          {checks.map((c) => (
            <li key={c.key} className="flex items-center gap-2 text-sm">
              <Dot tone={c.pass === null ? "none" : c.pass ? "ok" : "fail"} />
              <span className="min-w-0 flex-1 truncate">{t(copy.checks[c.key])}</span>
              <span dir="ltr" className="text-muted-foreground shrink-0 tabular-nums">
                {shown(c.key, c.value, isAr)} · {limit(c.key, t, isAr)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {gate && gate.reasons.length > 0 && (
        <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
          {gate.reasons.map((r) => (
            <li key={r} dir="auto">
              {r}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function WeekRow({ w, t, isAr }: { w: Week; t: T; isAr: boolean }) {
  return (
    <li>
      <Card>
        <span dir="ltr" className="font-medium tabular-nums">
          {t(copy.weekOf)} {w.week}
        </span>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Field label={t(copy.casesN)}>{w.cases}</Field>
          <Field label={t(copy.byAli)}>{w.closedAli}</Field>
          <Field label={t(copy.withAgent)}>{w.closedAliAgent}</Field>
          <Field label={t(copy.escalated)}>{w.escalated}</Field>
          <Field label={t(copy.openN)}>{w.open}</Field>
          <Field label={t(copy.firstReply)}>
            {minutes(w.medianFirstReplyMin, isAr)} · {minutes(w.p90FirstReplyMin, isAr)}
          </Field>
          <Field label={t(copy.closeTime)}>{minutes(w.medianCloseMin, isAr)}</Field>
          <Field label={t(copy.quality)}>
            <span dir="ltr">
              +{w.qualityUp} / -{w.qualityDown}
            </span>
          </Field>
          <Field label={t(copy.privacyBlocks)}>{w.privacyBlocks}</Field>
        </div>
      </Card>
    </li>
  )
}

export function Trial({ cases, lang, now, t, onChange }: { cases: Case[]; lang: Locale; now: number; t: T; onChange: () => void }) {
  const isAr = lang === "ar"
  const [card, setCard] = useState<Scorecard | null>(null)
  const compute = useAction()
  const load = useCallback(() => {
    void scorecard().then(setCard)
  }, [])
  useEffect(load, [load])

  if (card === null) return <Muted>{t(copy.loading)}</Muted>
  const empty = card === emptyScorecard || (card.weeks.length === 0 && card.gate === null && card.updated === null)
  const run = (
    <Pill
      disabled={compute.busy}
      onClick={() =>
        void compute.run(async () => {
          setCard(await computeScorecard())
          onChange()
        })
      }
    >
      {compute.busy ? t(copy.computing) : t(copy.compute)}
    </Pill>
  )
  const marking = toMark(cases)

  return (
    <div className="flex flex-col gap-6">
      {empty ? (
        <div className="flex flex-col items-start gap-3">
          <Muted>{t(copy.noScorecard)}</Muted>
          {run}
        </div>
      ) : (
        <>
          <GateBlock gate={card.gate} t={t} isAr={isAr} />
          <Muted className="text-xs">
            {t(copy.baseline)}: {t(copy.median)} {minutes(card.baseline.medianFirstReplyMin, isAr)} · p90 {minutes(card.baseline.p90FirstReplyMin, isAr)}
          </Muted>
          <RowList grid="flex flex-col gap-3">
            {weeksNewestFirst(card).map((w) => (
              <WeekRow key={w.week} w={w} t={t} isAr={isAr} />
            ))}
          </RowList>
          <div className="flex flex-wrap items-center gap-3">
            {run}
            {card.updated && (
              <span dir="ltr" className="text-muted-foreground text-xs">
                {t(copy.updatedAt)} {card.updated}
              </span>
            )}
          </div>
        </>
      )}
      <ErrorLine error={compute.error} />
      <section className="flex flex-col gap-3">
        <span className="text-muted-foreground text-sm">{t(copy.toMark)}</span>
        <CaseCards cases={marking} lang={lang} view="trial" now={now} t={t} empty={t(copy.noToMark)} column />
      </section>
    </div>
  )
}
