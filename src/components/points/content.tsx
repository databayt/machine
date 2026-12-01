"use client"

// points — the Points figures and the team table, one section of the Wallet ("What you are owed"). Content only; the Wallet
// reads the summary once and hands it here. Points only: the money is the pool's, and it is set by the company.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { mine, pointsText, teamRows, type Summary } from "./pure"

/** A number in its own left-to-right span, tabular so columns line up. */
function Num({ n, className }: { n: number; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {n}
    </span>
  )
}

/** `summary`: undefined while loading, null when it could not be read. */
export function PointsTable({ isAr, summary, login }: { isAr: boolean; summary: Summary | null | undefined; login: string | null }) {
  const t = tr(isAr)
  if (summary === undefined) return null
  if (summary === null) return <p className="text-sm text-muted-foreground">{t(copy.failed)}</p>

  const rows = teamRows(summary)
  const me = mine(summary, login)
  const figures = [...(summary.sprint ? [{ key: "sprint", label: copy.sprint, n: me.sprint }] : []), { key: "month", label: copy.month, n: me.month }, { key: "all", label: copy.all, n: me.all }]
  const mineRow = (l: string) => !!login && l.toLowerCase() === login.toLowerCase()

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t(copy.none)}</p>
  return (
    <>
      <div className="flex flex-wrap gap-x-12 gap-y-6">
        {figures.map((f) => (
          <div key={f.key} className="flex flex-col gap-1" aria-label={`${t(f.label)}: ${pointsText(f.n, isAr)}`}>
            <Num n={f.n} className="text-5xl font-semibold leading-none tracking-tight" />
            <span className="text-sm text-muted-foreground">{t(f.label)}</span>
          </div>
        ))}
      </div>
      <table className="w-full max-w-xl text-sm">
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="pb-2 pe-4 text-start font-normal">
              {t(copy.person)}
            </th>
            {summary.sprint && (
              <th scope="col" className="pb-2 ps-4 text-end font-normal">
                {t(copy.sprint)}
              </th>
            )}
            <th scope="col" className="pb-2 ps-4 text-end font-normal">
              {t(copy.month)}
            </th>
            <th scope="col" className="pb-2 ps-4 text-end font-normal">
              {t(copy.all)}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.login} className={cn("border-t border-foreground/10", mineRow(r.login) ? "text-foreground" : "text-muted-foreground")}>
              <td className="py-2 pe-4 text-start">{r.name}</td>
              {summary.sprint && (
                <td className="py-2 ps-4 text-end">
                  <Num n={r.sprint} />
                </td>
              )}
              <td className="py-2 ps-4 text-end">
                <Num n={r.month} />
              </td>
              <td className="py-2 ps-4 text-end">
                <Num n={r.all} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
