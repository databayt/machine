"use client"

// sales — the five views, content only: cards for what you open, buttons for what you do.
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Card, ErrorLine, Muted, Pill, useAction, type T } from "../support/parts"
import { approveWave, logTouch, openWhatsapp, salesPipeline } from "./actions"
import { copy } from "./config"
import { asOfText, barWidth, convLine, errorText, groupByStage, money, nameOf, rateLine, sentTarget, sortRows, topBottleneck } from "./pure"
import { DraftViewer, RowActions } from "./row-actions"
import type { Company, Metrics, Today, Wave } from "./types"

const lt = (isAr: boolean) => (en: string, ar: string) => (isAr ? ar : en)

/** A figure or an id inside Arabic text keeps its left-to-right order. */
function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {children}
    </span>
  )
}

function AsOf({ iso, t }: { iso: string | null; t: T }) {
  return (
    <Muted className="text-xs">
      {t(copy.asOf)} <Num>{asOfText(iso)}</Num>
    </Muted>
  )
}

// --- today ------------------------------------------------------------------------------------

export function TodayView({ today, names, lang, onChange }: { today: Today; names: Record<string, string>; lang: Locale; onChange: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const pick = lt(isAr)
  const rows = sortRows(today.rows)
  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 ? <Muted>{t(copy.noToday)}</Muted> : null}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={`${r.kind}:${r.companyId}`}>
            <TodayCard
              name={nameOf(names, r.companyId)}
              kind={t(copy.kinds[r.kind as keyof typeof copy.kinds] ?? { en: r.kind, ar: r.kind })}
              stage={r.stage}
              why={pick(r.whyEn, r.whyAr) || pick(r.whyAr, r.whyEn)}
              companyId={r.companyId}
              isDraft={r.kind === "draft"}
              t={t}
              onChange={onChange}
            />
          </li>
        ))}
      </ul>
      <AsOf iso={today.asOf} t={t} />
    </div>
  )
}

function TodayCard({ name, kind, stage, why, companyId, isDraft, t, onChange }: { name: string; kind: string; stage: string; why: string; companyId: string; isDraft: boolean; t: T; onChange: () => void }) {
  const wa = useAction()
  const sent = useAction()
  // After a wave text was opened, "Mark sent" waits for the person: sending is theirs, the app only records it.
  const [target, setTarget] = useState<{ wave: string; touch: number | null } | null>(null)
  const [recorded, setRecorded] = useState(false)
  const [bare, setBare] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  return (
    <Card>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span dir="auto" className="truncate font-medium">
          {name}
        </span>
        <span className="text-muted-foreground shrink-0 text-xs">
          {kind}
          {stage ? <> · <Num>{stage}</Num></> : null}
        </span>
      </div>
      {why ? (
        <p dir="auto" className="text-sm">
          {why}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Pill
          variant={isDraft ? "outline" : "default"}
          disabled={wa.busy}
          onClick={() =>
            void wa.run(async () => {
              const o = await openWhatsapp(companyId)
              setTarget(sentTarget(o))
              setBare(!o.withText)
              setRenderError(o.renderError)
              setRecorded(false)
            })
          }
        >
          {t(copy.openWhatsapp)}
        </Pill>
        {target ? (
          <Pill
            variant="default"
            disabled={sent.busy}
            onClick={() =>
              void sent.run(async () => {
                await logTouch(companyId, "sent", { wave: target.wave, touch: target.touch })
                setTarget(null)
                setRecorded(true)
                onChange()
              })
            }
          >
            {t(copy.markSent)}
          </Pill>
        ) : null}
        {recorded ? <span className="text-muted-foreground text-xs">{t(copy.sentRecorded)}</span> : null}
        {bare && !target && !renderError ? <span className="text-muted-foreground text-xs">{t(copy.openedBare)}</span> : null}
        {isDraft ? <DraftViewer companyId={companyId} t={t} /> : null}
      </div>
      <ErrorLine error={wa.error ?? sent.error ?? renderError} />
      <RowActions companyId={companyId} t={t} onChange={onChange} />
    </Card>
  )
}

// --- wave -------------------------------------------------------------------------------------

export function WaveView({ wave, names, lang, onChange }: { wave: Wave | null; names: Record<string, string>; lang: Locale; onChange: () => void }) {
  const t = tr(lang === "ar")
  const approve = useAction()
  if (!wave) return <Muted>{t(copy.noWave)}</Muted>
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-baseline gap-2">
            <Num className="font-medium">{wave.wave}</Num>
            <span className="text-muted-foreground text-sm">
              {wave.lane} · <Num>{wave.size}</Num> {t(copy.schools)}
            </span>
          </span>
          {wave.approved ? (
            <span className="text-sm">
              {t(copy.approvedBy)} <Num>{wave.approved.by}</Num> · <Num>{asOfText(wave.approved.at)}</Num>
            </span>
          ) : (
            <Pill
              variant="default"
              disabled={approve.busy}
              onClick={() =>
                void approve.run(async () => {
                  await approveWave(wave.wave)
                  onChange()
                })
              }
            >
              {approve.busy ? t(copy.approving) : t(copy.approve)}
            </Pill>
          )}
        </div>
        <ErrorLine error={approve.error} />
        <AsOf iso={wave.createdAt} t={t} />
      </Card>
      {wave.previews.length === 0 ? (
        <Muted>{t(copy.noPreview)}</Muted>
      ) : (
        wave.previews.map((p) => (
          <Card key={p.variantId}>
            <span className="text-muted-foreground text-xs">
              {t(copy.message)} · <Num>{p.variantId}</Num>
            </span>
            <p dir="auto" className="bg-muted/60 whitespace-pre-wrap rounded-xl p-3 text-sm leading-relaxed">
              {p.body}
            </p>
          </Card>
        ))
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {wave.rows.map((r) => (
          <li key={r.companyId}>
            <Card className="gap-1">
              <span dir="auto" className="truncate">
                {nameOf(names, r.companyId)}
              </span>
              <span className="text-muted-foreground text-xs">
                <Num>{r.segment}</Num> · <Num>{r.variantId}</Num>
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  )
}

// --- funnel -----------------------------------------------------------------------------------

export function FunnelView({ metrics, lang }: { metrics: Metrics; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const pick = lt(isAr)
  if (metrics.stages.length === 0) return <Muted>{t(copy.noNumbers)}</Muted>
  const max = Math.max(...metrics.stages.map((s) => s.count))
  const top = topBottleneck(metrics.bottlenecks)
  const label = (id: string) => {
    const s = metrics.stages.find((x) => x.id === id)
    return s ? pick(s.labelEn, s.labelAr) || id : id
  }
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <ul className="flex flex-col gap-3">
          {metrics.stages.map((s) => (
            <li key={s.id} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span>{pick(s.labelEn, s.labelAr) || s.id}</span>
                <span className="text-muted-foreground">
                  <Num className="text-foreground">{s.count}</Num> · <Num>{convLine(s.conv, t(copy.noSample))}</Num>
                </span>
              </div>
              <div className="bg-muted h-2 overflow-hidden rounded-full" dir="ltr">
                <div className="bg-foreground h-full rounded-full" style={{ width: `${barWidth(s.count, max)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {metrics.cash ? (
        <ul className="grid gap-3 sm:grid-cols-3">
          {(
            [
              [copy.quoted, metrics.cash.quotedSar],
              [copy.collected, metrics.cash.collectedSar],
              [copy.pipelineCash, metrics.cash.pipelineSar],
            ] as const
          ).map(([name, value]) => (
            <li key={name.en}>
              <Card className="gap-1">
                <span className="text-muted-foreground text-xs">{t(name)}</span>
                <span className="text-lg font-medium">
                  <Num>{money(value)}</Num> {t(copy.sar)}
                </span>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
      {top ? (
        <Card>
          <span className="text-muted-foreground text-xs">{t(copy.bottleneck)}</span>
          <span className="font-medium">{label(top.stage)}</span>
          <p dir="auto" className="text-sm">
            {pick(top.leverEn, top.leverAr) || pick(top.leverAr, top.leverEn)}
          </p>
        </Card>
      ) : null}
      {metrics.velocity.length > 0 ? (
        <Card>
          <span className="text-muted-foreground text-xs">{t(copy.velocity)}</span>
          <ul className="flex flex-col gap-1 text-sm">
            {metrics.velocity.map((v) => (
              <li key={`${v.from}:${v.to}`} className="flex items-baseline justify-between gap-3">
                <span>
                  {label(v.from)} → {label(v.to)}
                </span>
                <span className="text-muted-foreground">
                  {v.medianDays === null ? "—" : <><Num className="text-foreground">{v.medianDays}</Num> {t(copy.days)}</>} · <Num>n={v.n}</Num>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <AsOf iso={metrics.asOf} t={t} />
    </div>
  )
}

// --- templates --------------------------------------------------------------------------------

export function TemplatesView({ metrics, lang }: { metrics: Metrics; lang: Locale }) {
  const t = tr(lang === "ar")
  if (metrics.variants.length === 0) return <Muted>{t(copy.noNumbers)}</Muted>
  const th = "text-muted-foreground px-3 py-2 text-start text-xs font-normal"
  return (
    <div className="flex flex-col gap-3">
      <div className="bg-background overflow-x-auto rounded-2xl">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={th}>{t(copy.id)}</th>
              <th className={th}>{t(copy.lane)}</th>
              <th className={th}>{t(copy.active)}</th>
              <th className={th}>{t(copy.sent)}</th>
              <th className={th}>{t(copy.rate)}</th>
            </tr>
          </thead>
          <tbody>
            {metrics.variants.map((v) => (
              <tr key={v.id}>
                <td className="px-3 py-2"><Num>{v.id}</Num></td>
                <td className="px-3 py-2">{v.lane}</td>
                <td className="px-3 py-2">{v.active ? t(copy.yes) : t(copy.no)}</td>
                <td className="px-3 py-2"><Num>{v.sent}</Num></td>
                <td className="px-3 py-2"><Num>{rateLine(v.rate, v.lo, v.hi)}</Num></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AsOf iso={metrics.asOf} t={t} />
    </div>
  )
}

// --- pipeline ---------------------------------------------------------------------------------

export function PipelineView({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [companies, setCompanies] = useState<Company[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    salesPipeline().then(
      (list) => live && (setCompanies(list), setError(null)),
      (e) => live && setError(errorText(e)),
    )
    return () => {
      live = false
    }
  }, [round])
  if (error) return <ErrorLine error={`${t(copy.crmFailed)} ${error}`} />
  if (!companies) return <Muted>{t(copy.loading)}</Muted>
  if (companies.length === 0) return <Muted>{t(copy.noPipeline)}</Muted>
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {groupByStage(companies).map((g) => (
        <li key={g.stage} className="min-w-0">
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <Num className="font-medium">{g.stage}</Num>
              <Num className="text-muted-foreground text-sm">{g.companies.length}</Num>
            </div>
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm">
              {g.companies.map((c) => (
                <li key={c.id} className="flex flex-col gap-1 py-1">
                  <span dir="auto" className="truncate">
                    {c.name || c.id.slice(0, 8)}
                  </span>
                  <RowActions companyId={c.id} t={t} size="small" onChange={() => setRound((n) => n + 1)} />
                </li>
              ))}
            </ul>
          </Card>
        </li>
      ))}
    </ul>
  )
}
