"use client"

// sales — Sales > New today: the leads created in the last 1, 7 or 14 days, per brand: how many, how many can be reached, where they came from,
// and the newest few. A brand that failed says so for itself only. Under it, the jobs that find leads.
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, type T } from "../support/parts"
import { AsOf, Num } from "./parts"
import { LeadJobs } from "./new-jobs"
import { newCopy } from "./new-config"
import { DAYS, type Days, isNothing, leadJobSpecs, rowMeta, shownRows, sourcesText } from "./new-pure"
import type { JobSpec } from "./jobs"
import type { NewBrand } from "./types"
import { useLoad } from "./use-load"
import { salesNew } from "./words-actions"

export function NewView({ lang, jobs }: { lang: Locale; jobs: JobSpec[] }) {
  const t = tr(lang === "ar")
  const [days, setDays] = useState<Days>(1)
  const data = useLoad(() => salesNew(days), [days])
  const label = { 1: newCopy.day1, 7: newCopy.day7, 14: newCopy.day14 } as const

  if (!data.inApp) return null
  return (
    <div className="flex flex-col gap-4 font-sans text-sm">
      <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={t(newCopy.days)}>
        {DAYS.map((d) => (
          <Button key={d} type="button" role="tab" aria-selected={d === days} size="sm" variant={d === days ? "secondary" : "ghost"} className={cn("h-7 rounded-full px-3 text-xs", d === days ? "text-foreground font-semibold" : "text-muted-foreground font-normal")} onClick={() => setDays(d)}>
            {t(label[d])}
          </Button>
        ))}
      </div>
      {!data.value && !data.error ? <Muted>{t(newCopy.loading)}</Muted> : null}
      {data.error && !data.value ? <ErrorLine error={`${t(newCopy.failed)} ${data.error}`} /> : null}
      {data.value?.brands.length === 0 ? <Muted>{t(newCopy.none)}</Muted> : null}
      {data.value?.brands.map((b) => <Brand key={b.brand} b={b} days={days} t={t} />)}
      {data.value ? <AsOf iso={data.value.asOf} t={t} /> : null}
      <LeadJobs specs={leadJobSpecs(jobs)} lang={lang} />
    </div>
  )
}

function Brand({ b, days, t }: { b: NewBrand; days: Days; t: T }) {
  const [all, setAll] = useState(false)
  const name = newCopy.brands[b.brand]
  const { shown, hidden } = shownRows(b.rows, all)
  const sources = sourcesText(b.bySource)
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2">
        <span className="font-medium">{name ? t(name) : b.brand}</span>
        {b.error ? null : (
          <span className="text-muted-foreground text-xs">
            <Num>{b.total}</Num> {t(newCopy.total)}
            {b.total > 0 ? <> · <Num>{b.reachable}</Num> {t(newCopy.reachable)}</> : null}
          </span>
        )}
      </div>
      <ErrorLine error={b.error ? `${t(newCopy.brandFailed)} ${b.error}` : null} />
      {isNothing(b) ? <Muted className="text-xs">{t(days === 1 ? newCopy.nothingToday : newCopy.nothingDays)}</Muted> : null}
      {sources ? (
        <p dir="auto" className="text-muted-foreground text-xs">
          <Num>{sources}</Num>
        </p>
      ) : null}
      {shown.length > 0 ? (
        <ul className="divide-foreground/10 flex flex-col divide-y">
          {shown.map((r) => (
            <li key={r.id} className="flex min-w-0 items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate">
                <bdi>{r.name}</bdi>
              </span>
              <span dir="auto" className="text-muted-foreground shrink-0 text-xs">
                {rowMeta(r)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {hidden > 0 ? (
        <Button type="button" size="sm" variant="ghost" className="text-muted-foreground h-7 w-fit rounded-full px-3 text-xs" onClick={() => setAll(true)}>
          {`${t(newCopy.showAll)} (${b.rows.length})`}
        </Button>
      ) : null}
      {b.capped && all ? <Muted className="text-xs">{t(newCopy.capped)}</Muted> : null}
    </section>
  )
}
