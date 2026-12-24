"use client"

// mathematics/rounds — a try-it of the equal rounds with four made-up people. Real salaries are private: nothing here reads them.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import { Button } from "@/components/ui/button"

import { copy, fill } from "./config"
import { split } from "./split-pure"

const SALARIES = { A: 300, B: 500, C: 800, D: 1000 }
const MONTHS = [800, 1600, 2200, 2600, 3000]
const MOST = Math.max(...Object.values(SALARIES))

const usd = (n: number) => `$${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n)}`

export function Rounds({ isAr }: { isAr: boolean }) {
  const t = tr(isAr)
  const [money, setMoney] = useState(MONTHS[0])
  const { paid, met, above } = split(money, SALARIES)
  const [before, after] = t(copy.above).split("{n}")
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">{t(copy.madeUp)}</p>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t(copy.monthMoney)}>
        <span className="mb-1 w-full text-sm">{t(copy.monthMoney)}</span>
        {MONTHS.map((m) => (
          <Button key={m} type="button" size="sm" variant={m === money ? "default" : "ghost"} aria-pressed={m === money} onClick={() => setMoney(m)}>
            <span dir="ltr" className="tabular-nums">
              {usd(m)}
            </span>
          </Button>
        ))}
      </div>
      <ul className="flex flex-col gap-4" aria-live="polite">
        {Object.entries(SALARIES).map(([name, salary]) => (
          <li key={name} className="flex flex-col gap-1.5" aria-label={fill(t(copy.paidOf), { name, paid: usd(paid[name]), salary: usd(salary) })}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{name}</span>
              <span className="flex items-baseline gap-3">
                {met.includes(name) && <span className="text-muted-foreground">{t(copy.salaryMet)}</span>}
                <span dir="ltr" className="tabular-nums">
                  {usd(paid[name])} / {usd(salary)}
                </span>
              </span>
            </div>
            {/* The end of the track is the salary. */}
            <div aria-hidden className="h-2 overflow-hidden rounded-full bg-foreground/10" style={{ width: `${(salary / MOST) * 100}%` }}>
              <div className="h-full rounded-full bg-foreground transition-[width] motion-reduce:transition-none" style={{ width: `${(paid[name] / salary) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {above > 0 && (
        <p className="text-sm">
          {before}
          <span dir="ltr" className="tabular-nums">
            {usd(above)}
          </span>
          {after}
        </p>
      )}
    </div>
  )
}
