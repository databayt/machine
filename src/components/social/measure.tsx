"use client"

// social — Measure: the ledger of what went out, one row per post and channel, with its status and reach.
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { socialMeasure } from "./actions"
import { copy } from "./config"
import { Chip, Num, Stamp } from "./parts"
import { excerpt, labelOf, reachText, sortLedger, whenText } from "./pure"
import type { LedgerRow } from "./types"
import { useLoad, type Social } from "./use-social"

const tone = (status: string) => (/^(published|sent|ok)$/i.test(status) ? "ok" : /fail|error/i.test(status) ? "fail" : "muted")

export function MeasureView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const rows = useLoad<LedgerRow[]>(socialMeasure, [], true)
  if (rows.error) return <ErrorLine error={rows.error} />
  if (!rows.loaded) return <Muted>{t(copy.loading)}</Muted>
  if (rows.data.length === 0) return <Muted>{t(copy.noRows)}</Muted>
  const products = s.config?.products ?? []
  const channels = s.config?.channels ?? []

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-muted-foreground text-xs">
          {[copy.colBrand, copy.colChannel, copy.colText, copy.colStatus, copy.colWhen, copy.colReach].map((h) => (
            <th key={h.en} className="py-1 pe-3 text-start font-normal">
              {t(h)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-foreground/10 divide-y">
        {sortLedger(rows.data).map((r) => (
          <tr key={r.id}>
            <td className="py-2 pe-3">{labelOf(products, r.brand, isAr)}</td>
            <td className="py-2 pe-3">{labelOf(channels, r.channel, isAr)}</td>
            <td dir="auto" className="max-w-56 truncate py-2 pe-3 text-start">
              {excerpt(r.text, 60)}
            </td>
            <td className="py-2 pe-3">
              <Chip tone={tone(r.status)}>{r.status}</Chip>
            </td>
            <td className="text-muted-foreground py-2 pe-3 text-xs whitespace-nowrap">
              <Stamp>{whenText(r.when, isAr)}</Stamp>
            </td>
            <td className="py-2 pe-3">
              <Num>{reachText(r.reach)}</Num>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
