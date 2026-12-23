"use client"

// sales — Sales > Sending: every lane of the repo's brands (out-lanes: how many went, why nothing goes, and its switch folded under it), then what was sent
// today and what goes next, each school with the message behind a click.
// hogwarts writes the figures, kun keeps them, this only reads; a school's name comes from the CRM and is held in memory only.
import { useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, Pill, type T } from "../support/parts"
import { AsOf } from "./parts"
import { outCopy } from "./out-config"
import type { JobSpec } from "./jobs"
import { OutLanes } from "./out-lanes"
import { OutRowLine } from "./out-parts"
import { type OutItem, flatRows, outIds } from "./out-pure"
import { brandsOf } from "./queue-lanes"
import { shownRows } from "./new-pure"
import { salesOpeners, salesOut } from "./words-actions"
import { openerById } from "./words-pure"
import type { Opener } from "./types"
import { useLanes } from "./use-lanes"
import { useLoad } from "./use-load"
import { useNames } from "./use-names"

export function OutView({ lang, repo, jobs }: { lang: Locale; /** The repo picked under the card: only its brands' lanes show. */ repo?: string; /** The department's jobs, for a job lane's switch. */ jobs: JobSpec[] }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const read = useLoad(salesOut)
  const all = useLanes()
  const brands = useMemo(() => brandsOf(repo) as string[], [repo])
  const out = useMemo(() => read.value && { ...read.value, lanes: read.value.lanes.filter((l) => brands.includes(l.brand)) }, [read.value, brands])
  const lanes = useMemo(() => all && all.filter((l) => brands.includes(l.brand)), [all, brands])
  const rows = useMemo(() => flatRows(out), [out])
  const { names } = useNames(useMemo(() => outIds(out), [out]))
  const texts = useTexts()

  if (!read.inApp) return null
  if (!read.loaded && !out) return <Muted>{t(outCopy.loading)}</Muted>
  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      {out ? null : read.error ? <ErrorLine error={`${t(outCopy.failed)} ${read.error}`} /> : <Muted>{t(outCopy.none)}</Muted>}
      <OutLanes out={out?.lanes ?? []} rows={lanes} jobs={jobs} lang={lang} t={t} />
      {out && out.lanes.length > 0 ? (
        <>
          <Rows label={t(outCopy.sentToday)} empty={t(outCopy.nothingSent)} items={rows.sent} names={names} texts={texts} t={t} />
          <Rows label={t(outCopy.next)} empty={t(outCopy.nothingNext)} items={rows.next} names={names} texts={texts} t={t} />
        </>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        {out ? <AsOf iso={out.asOf} t={t} /> : <span />}
        <Pill variant="ghost" onClick={read.reload}>
          {t(outCopy.refresh)}
        </Pill>
      </div>
    </div>
  )
}

type TextsApi = ReturnType<typeof useTexts>

/** One list: the first few rows, "Show all" for the rest; a click on a message id opens its text under the row. */
function Rows({ label, empty, items, names, texts, t }: { label: string; empty: string; items: OutItem[]; names: Record<string, string>; texts: TextsApi; t: T }) {
  const [all, setAll] = useState(false)
  const { shown, hidden } = shownRows(items, all)
  return (
    <section className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      {items.length === 0 ? <Muted className="text-xs">{empty}</Muted> : null}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {shown.map((i, n) => {
          const id = `${label}:${n}:${i.row.companyId}:${i.row.variant}`
          return <OutRowLine key={id} row={i.row} name={names[i.row.companyId]} t={t} open={texts.open === id} text={texts.textOf(i.lane.brand, i.row.variant)} onToggle={() => texts.toggle(id, i.lane.brand)} />
        })}
      </ul>
      {hidden > 0 ? (
        <Pill variant="ghost" onClick={() => setAll(true)}>
          {`${t(outCopy.showAll)} (${items.length})`}
        </Pill>
      ) : null}
    </section>
  )
}

/** The text of a message id, read once per brand when a click first asks for it; `undefined` while it loads, null when the brand has no such id. */
function useTexts() {
  const [open, setOpen] = useState<string | null>(null)
  const [byBrand, setByBrand] = useState<Record<string, Opener[] | "failed">>({})
  const toggle = (id: string, brand: string) => {
    setOpen((o) => (o === id ? null : id))
    if (byBrand[brand] === undefined)
      void salesOpeners(brand)
        .then((list) => setByBrand((m) => ({ ...m, [brand]: list })))
        .catch(() => setByBrand((m) => ({ ...m, [brand]: "failed" })))
  }
  const textOf = (brand: string, id: string): string | null | undefined => {
    const list = byBrand[brand]
    if (list === undefined) return undefined
    return list === "failed" ? null : (openerById(list, id)?.text ?? null)
  }
  return { open, toggle, textOf }
}
