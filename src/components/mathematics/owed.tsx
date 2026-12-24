"use client"

// mathematics/owed — your share of what is left above every salary, and the points of the team.
import { tr } from "@/components/chat/config"

import { PointsTable } from "../points/content"
import { mine, type Summary } from "../points/pure"
import { copy, POOL } from "./config"
import { share } from "./score"

export function Owed({ isAr, summary, login }: { isAr: boolean; summary: Summary | null | undefined; login: string | null }) {
  const t = tr(isAr)
  const fmt = new Intl.NumberFormat(isAr ? "ar" : "en", { maximumFractionDigits: 1, style: "percent" })
  const money = new Intl.NumberFormat(isAr ? "ar" : "en", { maximumFractionDigits: 2 })
  const rows =
    summary &&
    (
      [
        ...(summary.sprint ? [{ key: "sprint" as const, label: copy.sprint, win: summary.sprint }] : []),
        { key: "month" as const, label: copy.month, win: summary.month },
        { key: "all" as const, label: copy.all, win: summary.all },
      ] as const
    ).map((r) => ({ ...r, ...share(mine(summary, login)[r.key], r.win.total, POOL[r.key]), pool: POOL[r.key] }))
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">{t(copy.shareFormula)}</p>
      {rows && (
        <table className="w-full max-w-xl text-sm">
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="pb-2 pe-4 text-start font-normal" />
              <th scope="col" className="pb-2 ps-4 text-end font-normal">
                {t(copy.yourShare)}
              </th>
              <th scope="col" className="pb-2 ps-4 text-end font-normal">
                {t(copy.poolLabel)}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-foreground/10">
                <td className="py-2 pe-4 text-start">{t(r.label)}</td>
                <td dir="ltr" className="py-2 ps-4 text-end tabular-nums">
                  {fmt.format(r.fraction)}
                  {r.pool > 0 && ` · ${money.format(r.amount)} ${POOL.currency}`}
                </td>
                <td className="py-2 ps-4 text-end text-muted-foreground">
                  {r.pool > 0 ? (
                    <span dir="ltr" className="tabular-nums">
                      {money.format(r.pool)} {POOL.currency}
                    </span>
                  ) : (
                    t(copy.poolUnset)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <PointsTable isAr={isAr} summary={summary} login={login} />
    </div>
  )
}
