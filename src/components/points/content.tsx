"use client"

// points — the Points view: this person's three figures, then the team. Content only: no title, toolbar or links; the sidebar
// (Mathematics > Points) is the breadcrumb. Points only, never money. Read once in the client (static export).
import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { getProfile } from "../profile/actions"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import PageView from "../web/page"
import { pointsSummary } from "./actions"
import { copy } from "./config"
import { mine, parseSummary, pointsText, teamRows, type Summary } from "./pure"

/** A number in its own left-to-right span, tabular so columns line up. */
function Num({ n, className }: { n: number; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {n}
    </span>
  )
}

/**
 * `/mathematics/`: kun's docs page, or `?view=points` the Points view. The query is read here, in the client, because a static
 * export cannot read it on the server; useSearchParams needs its Suspense boundary.
 */
export function MathematicsView({ lang, url, title }: { lang: Locale; url: string; title: string }) {
  return (
    <Suspense fallback={null}>
      <Switch lang={lang} url={url} title={title} />
    </Suspense>
  )
}

function Switch({ lang, url, title }: { lang: Locale; url: string; title: string }) {
  const view = useSearchParams().get("view")
  return view === "points" ? <Points lang={lang} /> : <PageView lang={lang} id="mathematics" url={url} title={title} />
}

export default function Points({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  // undefined while loading, null when it could not be read.
  const [summary, setSummary] = useState<Summary | null | undefined>(undefined)
  const [login, setLogin] = useState<string | null>(null)

  useEffect(() => {
    if (!inApp) return
    let live = true
    pointsSummary().then((raw) => live && setSummary(parseSummary(raw)))
    getProfile()
      .then((p) => live && setLogin(p?.login ?? null))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [inApp])

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const rows = summary ? teamRows(summary) : []
  const me = summary ? mine(summary, login) : null
  const figures = me && summary ? [...(summary.sprint ? [{ key: "sprint", label: copy.sprint, n: me.sprint }] : []), { key: "month", label: copy.month, n: me.month }, { key: "all", label: copy.all, n: me.all }] : []
  const mineRow = (l: string) => !!login && l.toLowerCase() === login.toLowerCase()

  return (
    <PageShell title={t(copy.title)}>
      {summary === undefined ? null : summary === null ? (
        <p className="text-sm text-muted-foreground">{t(copy.failed)}</p>
      ) : (
        <>
          {rows.length > 0 && (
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
          )}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">{t(copy.none)}</p>}
          <div className="flex max-w-xl flex-col gap-1 text-sm text-muted-foreground">
            <p>{t(copy.shareNote)}</p>
            <p>{t(copy.countNote)}</p>
          </div>
        </>
      )}
    </PageShell>
  )
}
