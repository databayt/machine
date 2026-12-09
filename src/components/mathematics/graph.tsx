"use client"

// mathematics — "What you did": a GitHub-style contribution graph (the grid, levels and month marks of hogwarts' profile graph),
// over GitHub's own counts for the signed-in person. No GitHub, no graph data: an honest empty grid and a hint, never made-up days.
import { useEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import { Button } from "@/components/ui/button"

import { blankGrid, contributions, type Read } from "./actions"
import { copy, LEVEL_COLORS } from "./config"
import type { Contributions, Grid } from "./types"

const CELL = 11
const GAP = 3
const NO_GRID: Grid = { weeks: [], marks: [] }

/** The year's counts, lifted so the scoring and owed sections can use them. */
export function ContributionGraph({ isAr, onData }: { isAr: boolean; onData?: (c: Contributions | null, year: number) => void }) {
  const t = tr(isAr)
  const now = new Date().getFullYear()
  const [year, setYear] = useState(now)
  const [read, setRead] = useState<Read | undefined>(undefined)
  const [blank, setBlank] = useState<{ year: number; grid: Grid } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setRead(undefined)
    contributions(year).then((r) => {
      if (!live) return
      setRead(r)
      onData?.(r.ok ? r.data : null, year)
    })
    return () => {
      live = false
    }
  }, [year, onData])

  // The empty grid is Rust's too: it shows while GitHub answers and when it cannot.
  useEffect(() => {
    let live = true
    void blankGrid(year).then((grid) => live && grid && setBlank({ year, grid }))
    return () => {
      live = false
    }
  }, [year])

  const data = read?.ok ? read.data : null
  const { weeks, marks } = data?.grid ?? (blank?.year === year ? blank.grid : NO_GRID)
  const locale = isAr ? "ar" : "en"
  const months = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { month: "short" })
    return Array.from({ length: 12 }, (_, i) => f.format(new Date(2024, i, 1)))
  }, [locale])
  const day = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "long", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }), [locale])
  const total = data?.total ?? 0

  // Fit the year to the width when it can (no half-cut first month); scroll only on a narrow window.
  const [cell, setCell] = useState(CELL)
  useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === "undefined") return
    const fit = () => {
      const cols = Math.max(weeks.length, 1)
      const room = el.clientWidth - 44 // the weekday column and its margin
      setCell(Math.max(7, Math.min(CELL, Math.floor(room / cols) - GAP)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [weeks.length])

  // Open on the most recent weeks, like the hogwarts graph (the grid is always left to right, like GitHub's).
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollLeft = el.scrollWidth - el.clientWidth
  }, [weeks, cell])

  const stats = data
    ? [
        { label: copy.commits, n: data.commits },
        { label: copy.pulls, n: data.pull_requests },
        { label: copy.issues, n: data.issues },
        { label: copy.reviews, n: data.reviews },
      ]
    : []

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium" aria-live="polite">
          {read === undefined ? t(copy.loading) : data ? (
            <>
              <span dir="ltr" className="tabular-nums">
                {total}
              </span>{" "}
              {t(copy.total)} <span dir="ltr">{year}</span>
            </>
          ) : null}
        </p>
        <div className="flex gap-1" role="group" aria-label={t(copy.year)}>
          {[now, now - 1, now - 2].map((y) => (
            <Button key={y} type="button" size="sm" variant={y === year ? "default" : "ghost"} aria-pressed={y === year} onClick={() => setYear(y)}>
              <span dir="ltr">{y}</span>
            </Button>
          ))}
        </div>
      </div>

      <div ref={scroller} dir="ltr" className="overflow-x-auto pb-2">
        <div className="min-w-max">
          <div className="relative ms-9 mb-1 h-3.5">
            {marks.map((m) => (
              <span key={m.month} className="absolute text-[10px] text-muted-foreground" style={{ insetInlineStart: m.col * (cell + GAP) }}>
                {months[m.month]}
              </span>
            ))}
          </div>
          <div className="flex">
            <div className="me-2 flex w-7 flex-col text-[10px] leading-[11px] text-muted-foreground" style={{ gap: GAP }} aria-hidden>
              {["", "Mon", "", "Wed", "", "Fri", ""].map((d, i) => (
                <span key={i} style={{ height: cell }}>
                  {isAr ? "" : d}
                </span>
              ))}
            </div>
            <div className="flex" style={{ gap: GAP }} role="img" aria-label={`${t(copy.sections.did)} ${year}`}>
              {weeks.map((w, wi) => (
                <div key={wi} className="flex flex-col" style={{ gap: GAP }}>
                  {w.map((c, di) =>
                    c ? (
                      <span
                        key={di}
                        title={`${c.count > 0 ? c.count : t(copy.none)} · ${day.format(new Date(`${c.date}T00:00:00Z`))}`}
                        className={cn("rounded-[3px]", read === undefined && "opacity-50")}
                        style={{ width: cell, height: cell, background: LEVEL_COLORS[c.level] }}
                      />
                    ) : (
                      <span key={di} aria-hidden className="opacity-0" style={{ width: cell, height: cell }} />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
        <span>{t(copy.less)}</span>
        {LEVEL_COLORS.map((c, i) => (
          <span key={i} aria-hidden className="rounded-[3px]" style={{ width: CELL, height: CELL, background: c }} />
        ))}
        <span>{t(copy.more)}</span>
      </div>

      {read && !read.ok && (
        <p className="text-sm text-muted-foreground">{read.error === "no-gh" ? t(copy.noGh) : read.error === "not-signed-in" ? t(copy.signIn) : t(copy.failed)}</p>
      )}

      {data && (
        <>
          <div className="flex flex-wrap gap-x-10 gap-y-4">
            {stats.map((s) => (
              <div key={s.label.en} className="flex flex-col gap-0.5">
                <span dir="ltr" className="text-3xl font-semibold leading-none tabular-nums">
                  {s.n}
                </span>
                <span className="text-sm text-muted-foreground">{t(s.label)}</span>
              </div>
            ))}
          </div>
          {data.repos.length > 0 && (
            <div className="flex max-w-xl flex-col gap-1">
              <h3 className="text-sm text-muted-foreground">{t(copy.perRepo)}</h3>
              <ul className="text-sm">
                {data.repos.map((r) => (
                  <li key={r.repo} className="flex justify-between border-t border-foreground/10 py-1.5">
                    <span dir="ltr">{r.repo}</span>
                    <span dir="ltr" className="tabular-nums">
                      {r.count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <p className="max-w-xl text-xs text-muted-foreground">{t(copy.rules)}</p>
    </div>
  )
}
