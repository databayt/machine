"use client"

// sales — the line from "ready" to "paying": a count and a share per step, its schools one tap away, then the math.
import { useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { tr, type Copy } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { copy } from "./config"
import { Num, small } from "./parts"
import type { StartFormula } from "./row-actions"
import { asOfText, money } from "./show"
import { PeopleList } from "./today-view"
import type { Owner } from "./owners"
import type { SalesState } from "./types"

/** The line from "ready" to "paying": a count and a share per step, its schools one tap away, the next thing to do on its step, then the math. */
export function FunnelView({ state, names, owners, lang, onChange, onFormula, onWave }: { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; onFormula?: StartFormula; onWave?: () => void }) {
  const t = tr(lang === "ar")
  const [open, setOpen] = useState<string | null>(null)
  const line = state.metrics.line
  if (!line) return <Muted>{t(copy.noNumbers)}</Muted>
  const waves = state.waves.filter((w) => w.open)
  const head = "text-muted-foreground text-xs"
  const facts: [Copy, string, string?][] = [
    [copy.perSale, `${line.assumed ? "~" : ""}${money(line.perPaying)}`],
    [copy.allBring, `~${line.expectedPaying}`],
    [copy.yearly, `~${money(line.expectedSar)}`, t(copy.sar)],
  ]
  return (
    <div className="flex flex-col gap-4" title={state.metrics.asOf ? `${t(copy.asOf)} ${asOfText(state.metrics.asOf)}` : undefined}>
      <ul className="flex flex-col">
        {line.steps.map((s) => {
          const word = copy.steps[s.id as keyof typeof copy.steps]
          const people = state.today.byStep[s.id] ?? []
          const isOpen = open === s.id && people.length > 0
          const act = s.id === "shortlist" && waves.length > 0 && onWave ? t(waves.some((w) => !w.approved) ? copy.review : copy.sendThem) : null
          const cells = (
            <>
              <span className="w-28 shrink-0 truncate text-start">{word ? t(word) : s.id}</span>
              <span className="bg-muted h-2 min-w-0 flex-1 overflow-hidden rounded-full">
                <span className="bg-foreground block h-full rounded-full" style={{ width: `${s.bar}%` }} />
              </span>
              <Num className="w-10 shrink-0 text-end font-medium">{s.count}</Num>
            </>
          )
          const row = "flex h-8 min-w-0 flex-1 items-center gap-3 text-sm"
          return (
            <li key={s.id}>
              <div className="flex items-center gap-3">
                {people.length > 0 ? (
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)} className={row}>
                    {cells}
                  </button>
                ) : (
                  <div className={row}>{cells}</div>
                )}
                <span className="flex w-16 shrink-0 justify-end" title={s.rateTitle ?? undefined}>
                  {act ? (
                    <Button type="button" size="sm" className={small} onClick={onWave}>
                      {act}
                    </Button>
                  ) : (
                    <Num className={head}>{s.rateText}</Num>
                  )}
                </span>
              </div>
              {isOpen ? (
                <div className="border-border my-1 ms-1 border-s ps-3">
                  <PeopleList rows={people} names={names} owners={owners} lang={lang} onChange={onChange} onFormula={onFormula} />
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      <ul className="grid grid-cols-3 gap-3">
        {facts.map(([name, value, unit]) => (
          <li key={name.en} className="flex min-w-0 flex-col">
            <span className={cn(head, "truncate")}>{t(name)}</span>
            <span className="truncate text-sm font-medium">
              <Num>{value}</Num> {unit ? <span className={cn(head, "font-normal")}>{unit}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className={head}>
        {t(copy.sources)}: {t(copy.fromWave)} <Num>{line.fromWave}</Num> · {t(copy.fromChat)} <Num>{line.fromChat}</Num> · {t(copy.fromPeople)} <Num>{line.fromPeople}</Num>
        {line.assumed ? (
          <>
            <br />
            {t(copy.estimate)}
          </>
        ) : null}
      </p>
    </div>
  )
}
