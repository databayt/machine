"use client"

// mathematics — money, offers and compensation in the open: what you did, how it is scored, what you are owed, a ledger anyone can
// verify, and the fairness rules. A transparent ledger (a local hash chain), not a blockchain. `?view=points` opens "owed".
import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"

import { SplitLayout } from "../docs/layout"
import { getProfile } from "../profile/actions"
import { pointsSummary } from "../points/actions"
import { PointsTable } from "../points/content"
import { mine, parseSummary, type Summary } from "../points/pure"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { WalletSkeleton } from "./loading"
import { ContributionGraph } from "./graph"
import { copy, POOL, SECTIONS, WEIGHTS, type SectionId } from "./config"
import { chain, entriesOf, verify, type Line } from "./ledger"
import { score, share } from "./score"
import type { Contributions } from "./types"

export default function WalletContent({ lang }: { lang: Locale }) {
  return (
    <Suspense
      fallback={
        <PageShell title={tr(lang === "ar")(copy.title)} className="max-w-5xl">
          <WalletSkeleton />
        </PageShell>
      }
    >
      <Wallet lang={lang} />
    </Suspense>
  )
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""))

function Wallet({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  // The query is read in the client: a static export cannot read it on the server.
  const view = useSearchParams().get("view")
  // null: the index. `?view=points` opens straight on what you are owed.
  const [section, setSection] = useState<SectionId | null>(view === "points" ? "owed" : null)
  useEffect(() => {
    if (view === "points") setSection("owed")
  }, [view])

  const [raw, setRaw] = useState<unknown>(undefined)
  const [login, setLogin] = useState<string | null>(null)
  const [activity, setActivity] = useState<Contributions | null>(null)
  const onData = useCallback((c: Contributions | null) => setActivity(c), [])

  useEffect(() => {
    if (!inApp) return
    let live = true
    pointsSummary().then((r) => live && setRaw(r))
    getProfile()
      .then((p) => live && setLogin(p?.login ?? null))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [inApp])

  const summary: Summary | null | undefined = useMemo(() => (raw === undefined ? undefined : parseSummary(raw)), [raw])

  if (inApp === null)
    return (
      <PageShell title={t(copy.title)} className="max-w-5xl">
        <WalletSkeleton />
      </PageShell>
    )
  const items = SECTIONS.map((id) => ({ id, label: t(copy.sections[id]) }))

  return (
    <PageShell title={t(copy.title)} className="max-w-5xl">
      {!inApp ? (
        <OpenInMachine lang={lang} />
      ) : (
        <SplitLayout
          label={t(copy.title)}
          items={items}
          active={section}
          onPick={(id) => setSection(id as SectionId | null)}
          indexLabel={t(copy.index)}
          intro={<p className="text-sm text-muted-foreground">{t(copy.intro)}</p>}
        >
          {section === "did" && <ContributionGraph isAr={isAr} onData={onData} />}
          {section === "scored" && <Scored isAr={isAr} summary={summary} login={login} activity={activity} />}
          {section === "owed" && <Owed isAr={isAr} summary={summary} login={login} />}
          {section === "ledger" && <Ledger isAr={isAr} raw={raw} />}
          {section === "fair" && <Fair isAr={isAr} />}
        </SplitLayout>
      )}
    </PageShell>
  )
}

function Scored({ isAr, summary, login, activity }: { isAr: boolean; summary: Summary | null | undefined; login: string | null; activity: Contributions | null }) {
  const t = tr(isAr)
  const points = summary ? mine(summary, login).all : 0
  const formula = fill(t(copy.formula), { point: WEIGHTS.point, review: WEIGHTS.review, pr: WEIGHTS.pullRequest, issue: WEIGHTS.issue, commit: WEIGHTS.commit })
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-md bg-muted px-4 py-3 text-sm leading-relaxed">{formula}</p>
      <div className="flex flex-col gap-1">
        <span dir="ltr" className="text-5xl font-semibold leading-none tabular-nums">
          {score(points, activity, WEIGHTS)}
        </span>
        <span className="text-sm text-muted-foreground">{t(copy.yourScore)}</span>
      </div>
      <p className="text-sm text-muted-foreground">{t(copy.scoredNote)}</p>
      <p className="text-sm text-muted-foreground">{t(copy.countNote)}</p>
    </div>
  )
}

function Owed({ isAr, summary, login }: { isAr: boolean; summary: Summary | null | undefined; login: string | null }) {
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
      <div className="flex max-w-xl flex-col gap-1 text-sm text-muted-foreground">
        <p>{t(copy.shareNote)}</p>
        <p>{t(copy.countNote)}</p>
      </div>
    </div>
  )
}

function Ledger({ isAr, raw }: { isAr: boolean; raw: unknown }) {
  const t = tr(isAr)
  const [lines, setLines] = useState<Line[]>([])
  const [state, setState] = useState<"idle" | "busy" | { ok: true; head: string } | { ok: false; n: number }>("idle")

  useEffect(() => {
    let live = true
    setState("idle")
    chain(entriesOf(raw)).then((l) => live && setLines(l))
    return () => {
      live = false
    }
  }, [raw])

  async function check() {
    setState("busy")
    setState(await verify(lines))
  }
  const done = typeof state === "object" ? state : null

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{t(copy.ledgerIntro)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" disabled={state === "busy"} onClick={check}>
          {state === "busy" ? t(copy.verifying) : t(copy.verify)}
        </Button>
        {done && (
          <p role="status" className={done.ok ? "text-sm text-emerald-600 dark:text-emerald-400" : "text-sm text-destructive"}>
            {done.ok ? (
              <>
                ✓ {fill(t(copy.okLine), { n: lines.length })} <code dir="ltr" className="break-all text-xs">{done.head.slice(0, 16)}…</code>
              </>
            ) : (
              <>✗ {fill(t(copy.badLine), { n: done.n })}</>
            )}
          </p>
        )}
      </div>
      {done?.ok && <p className="text-xs text-muted-foreground">{t(copy.headNote)}</p>}
      {raw !== undefined && lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t(copy.noLedger)}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                {[copy.colN, copy.colIssue, copy.colWho, copy.colPoints, copy.colHash].map((c) => (
                  <th key={c.en} scope="col" className="pb-2 pe-4 text-start font-normal">
                    {t(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.n} className="border-t border-foreground/10">
                  <td dir="ltr" className="py-1.5 pe-4 text-start tabular-nums text-muted-foreground">
                    {l.n}
                  </td>
                  <td dir="ltr" className="py-1.5 pe-4 text-start">
                    {l.issue}
                  </td>
                  <td dir="ltr" className="py-1.5 pe-4 text-start">
                    {l.login}
                  </td>
                  <td dir="ltr" className="py-1.5 pe-4 text-start tabular-nums">
                    {l.share}
                  </td>
                  <td dir="ltr" className="py-1.5 text-start font-mono text-xs text-muted-foreground" title={l.hash}>
                    {l.hash.slice(0, 12)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Fair({ isAr }: { isAr: boolean }) {
  const list = isAr ? copy.principles.ar : copy.principles.en
  return (
    <dl className="flex flex-col gap-5">
      {list.map(([title, body]) => (
        <div key={title} className="flex flex-col gap-1">
          <dt className="font-medium">{title}</dt>
          <dd className="text-sm leading-relaxed text-muted-foreground">{body}</dd>
        </div>
      ))}
    </dl>
  )
}
