"use client"

// sales — Sales > Doors: which door brings leads each week (clicks, leads, answered, not answered, trials, paid), and the leads still waiting for
// an answer, oldest first, each with "Mark answered". Before the ledger exists the screen says so in one line. Rust orders everything.
import { useCallback, useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { useInMachine } from "../shell/content"
import { ErrorLine, Muted, Pill } from "../support/parts"
import { doorsCopy } from "./doors-config"
import { salesDoorAnswer, salesDoors } from "./doors-actions"
import { Num } from "./parts"
import { errorText } from "./show"
import { waitText } from "./span-pure"
import type { DoorsState, DoorWeek } from "./types"

const COLUMNS = ["clicks", "leads", "answered", "notAnswered", "trials", "paid"] as const

export function DoorsView({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [state, setState] = useState<DoorsState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [answerError, setAnswerError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setState(await salesDoors())
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [])
  useEffect(() => {
    if (inApp === true) void load()
  }, [inApp, load])

  if (!inApp) return null
  if (error) return <ErrorLine error={`${t(doorsCopy.failed)} ${error}`} />
  if (!state) return <Muted>{t(doorsCopy.loading)}</Muted>
  if (!state.ready) return <Muted>{t(doorsCopy.pending)}</Muted>

  const answer = async (id: string) => {
    setBusy(id)
    setAnswerError(null)
    try {
      await salesDoorAnswer(id)
      await load()
    } catch (e) {
      setAnswerError(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  const byWeek = groupWeeks(state.weeks)

  return (
    <div className="flex flex-col gap-4 font-sans text-sm">
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">{t(doorsCopy.waiting)}</span>
          <Pill variant="ghost" disabled={busy !== null} onClick={() => void load()}>
            {t(doorsCopy.refresh)}
          </Pill>
        </div>
        {state.open.length === 0 ? (
          <Muted className="text-xs">{t(doorsCopy.noneWaiting)}</Muted>
        ) : (
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {state.open.map((o) => (
              <li key={o.id} className="flex min-w-0 items-center justify-between gap-2 py-1.5">
                <span className="flex min-w-0 flex-col">
                  <Num className="truncate">{o.door}</Num>
                  <Muted className="text-xs">{waitText(o.ageMinutes, isAr)}</Muted>
                </span>
                <Pill disabled={busy !== null} onClick={() => void answer(o.id)}>
                  {t(doorsCopy.markAnswered)}
                </Pill>
              </li>
            ))}
          </ul>
        )}
        <ErrorLine error={answerError ? `${t(doorsCopy.answerFailed)} ${answerError}` : null} />
      </section>
      {byWeek.length === 0 ? <Muted>{t(doorsCopy.empty)}</Muted> : null}
      {byWeek.map(([week, rows]) => (
        <section key={week} className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">
            {t(doorsCopy.weekOf)} <Num>{week}</Num>
          </span>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1 text-start font-normal">{t(doorsCopy.door)}</th>
                  {COLUMNS.map((c) => (
                    <th key={c} className="px-2 py-1 text-end font-normal">
                      {t(doorsCopy[c])}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.door} className="border-foreground/10 border-t">
                    <td className="py-1">
                      <Num>{r.door}</Num>
                    </td>
                    {COLUMNS.map((c) => (
                      <td key={c} className="px-2 py-1 text-end">
                        <Num>{r[c]}</Num>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}

/** The rows grouped by week, in the order Rust sent them (newest week first). */
function groupWeeks(rows: DoorWeek[]): [string, DoorWeek[]][] {
  const out: [string, DoorWeek[]][] = []
  for (const r of rows) {
    const last = out[out.length - 1]
    if (last && last[0] === r.week) last[1].push(r)
    else out.push([r.week, [r]])
  }
  return out
}
