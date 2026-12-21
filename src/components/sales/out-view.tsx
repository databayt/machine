"use client"

// sales — Sales > Going out: each lane that sends (channel, on or off, how many went of how many may, why nothing goes, a mark when a person must act),
// then what was sent today and what goes next, each school with the message behind a click. Lanes that send nothing yet fold into one line each.
// hogwarts writes the figures, kun keeps them, this only reads; a school's name comes from the CRM and is held in memory only.
import { useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, Pill, type T } from "../support/parts"
import { AsOf } from "./parts"
import { outCopy } from "./out-config"
import { LaneCard, OutRowLine, laneTitle } from "./out-parts"
import { type OutItem, flatRows, outIds, waitWords, waitingLanes } from "./out-pure"
import { shownRows } from "./new-pure"
import { salesOpeners, salesOut } from "./words-actions"
import { openerById } from "./words-pure"
import type { Opener } from "./types"
import { useLanes } from "./use-lanes"
import { useLoad } from "./use-load"
import { useNames } from "./use-names"

export function OutView({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const out = useLoad(salesOut)
  const lanes = useLanes()
  const rows = useMemo(() => flatRows(out.value), [out.value])
  const { names } = useNames(useMemo(() => outIds(out.value), [out.value]))
  const texts = useTexts()

  if (!out.inApp) return null
  if (!out.loaded && !out.value) return <Muted>{t(outCopy.loading)}</Muted>
  if (out.error && !out.value) return <ErrorLine error={`${t(outCopy.failed)} ${out.error}`} />
  if (!out.value) return <Muted>{t(outCopy.none)}</Muted>
  const waits = waitingLanes(lanes, out.value.lanes)

  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {out.value.lanes.map((lane) => (
          <li key={`${lane.brand}/${lane.lane}/${lane.channel}`} className="py-2 first:pt-0 last:pb-0">
            <LaneCard lane={lane} t={t} isAr={isAr} />
          </li>
        ))}
      </ul>
      <Rows label={t(outCopy.sentToday)} empty={t(outCopy.nothingSent)} items={rows.sent} names={names} texts={texts} t={t} />
      <Rows label={t(outCopy.next)} empty={t(outCopy.nothingNext)} items={rows.next} names={names} texts={texts} t={t} />
      <Folded rows={waits.list} what="list" isAr={isAr} t={t} />
      <Folded rows={waits.person} what="person" isAr={isAr} t={t} />
      <div className="flex items-center justify-between gap-2">
        <AsOf iso={out.value.asOf} t={t} />
        <Pill variant="ghost" onClick={out.reload}>
          {t(outCopy.refresh)}
        </Pill>
      </div>
    </div>
  )
}

/** The lanes that do not send yet, as one collapsed line that opens to their names. */
function Folded({ rows, what, isAr, t }: { rows: { brand: string; id: string }[]; what: "list" | "person"; isAr: boolean; t: T }) {
  if (rows.length === 0) return null
  return (
    <details className="text-muted-foreground text-xs">
      <summary className="cursor-pointer">{waitWords(rows.length, what, isAr)}</summary>
      <ul className="ps-4 pt-1">
        {rows.map((r) => (
          <li key={`${r.brand}/${r.id}`} dir="auto">
            {laneTitle(r.brand, r.id, t)}
          </li>
        ))}
      </ul>
    </details>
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
