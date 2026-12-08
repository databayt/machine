"use client"

// sales — the five views, content only: cards for what you open, buttons for what you do.
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { tr } from "@/components/chat/config"
import { emitChatResult } from "@/components/chat/result"
import type { Locale } from "@/components/local/config"

import { Card, ErrorLine, Muted, Pill, useAction, type T } from "../support/parts"
import { approveWave, logTouch, openWhatsapp, salesPipeline } from "./actions"
import { copy } from "./config"
import { asOfText, barWidth, convLine, errorText, groupByStage, money, pct, rateLine, sentTarget, sortRows, topBottleneck, waveLine } from "./pure"
import { DraftViewer, RowActions, type StartFormula } from "./row-actions"
import type { Owner } from "./pure"
import type { Company, Metrics, Today, Wave } from "./types"
import type { useMine } from "./use-sales"

const lt = (isAr: boolean) => (en: string, ar: string) => (isAr ? ar : en)

/** A figure or an id inside Arabic text keeps its left-to-right order. */
export function Num({ children, className }: { children: React.ReactNode; className?: string }) {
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

/** The Mine toggle, and when this login names no CRM member, the one-time "I am…" pick (remembered on this machine). */
function MineBar({ mine, t }: { mine: Mine; t: T }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Pill onClick={() => mine.setActive(!mine.active)}>
        <span className={cn(mine.active && "font-medium")}>{mine.active ? t(copy.mine) : t(copy.everyone)}</span>
      </Pill>
      {mine.active && mine.needsPick && !mine.ownerId ? (
        <select
          aria-label={t(copy.whoAmI)}
          value={mine.picked ?? ""}
          onChange={(e) => mine.pick(e.target.value)}
          className="bg-muted text-muted-foreground h-7 rounded-full px-3 text-xs outline-none"
        >
          <option value="">{t(copy.whoAmI)}</option>
          {mine.owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  )
}

type Mine = ReturnType<typeof useMine>

export function TodayView({ today, names, owners, mine, namesError, lang, onChange, onFormula }: { today: Today; names: Record<string, string>; owners: Record<string, Owner>; mine: Mine; namesError?: string | null; lang: Locale; onChange: () => void; onFormula?: StartFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const pick = lt(isAr)
  const rows = mine.filter(sortRows(today.rows))
  return (
    <div className="flex flex-col gap-2">
      {today.rows.length > 0 ? <MineBar mine={mine} t={t} /> : null}
      {rows.length === 0 ? <Muted>{t(copy.noToday)}</Muted> : null}
      {namesError && rows.length > 0 ? (
        <p dir="auto" className="text-muted-foreground text-xs">
          {t(copy.namesFailed)} {errorText(namesError)}
        </p>
      ) : null}
      {/* One compact row per school, hairlines between: the list stays short enough for the menu. */}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {rows.map((r) => (
          <li key={`${r.kind}:${r.companyId}`} className="py-2 first:pt-0 last:pb-0">
            <TodayRow
              name={names[r.companyId] || t(copy.unnamed)}
              named={!!names[r.companyId]}
              line={todoLine(r.kind, r.stage, t)}
              why={pick(r.whyEn, r.whyAr) || pick(r.whyAr, r.whyEn)}
              owner={owners[r.companyId]?.name ?? ""}
              companyId={r.companyId}
              isDraft={r.kind === "draft"}
              t={t}
              onChange={onChange}
              onFormula={onFormula}
            />
          </li>
        ))}
      </ul>
      <AsOf iso={today.asOf} t={t} />
    </div>
  )
}

/** WhatsApp's own mark, in its brand green. */
export function WhatsappIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="#25D366">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  )
}

const small = "h-7 rounded-full px-3 text-xs"

/** "Interested · Follow up with them personally": the stage, then what to do, both in a sales lead's words. */
function todoLine(kind: string, stage: string, t: T): string {
  const stageWord = copy.stageWords[stage.toLowerCase() as keyof typeof copy.stageWords]
  const todo = copy.todo[kind as keyof typeof copy.todo]
  return [stageWord ? t(stageWord) : "", todo ? t(todo) : ""].filter(Boolean).join(" · ")
}

/** WhatsApp, then Mark sent: the app opens the chat with the approved text; sending is the person's, the app only records it. */
function useSend(companyId: string, t: T, onChange: () => void) {
  const wa = useAction()
  const sent = useAction()
  // After a wave text was opened, "Mark sent" waits for the person.
  const [target, setTarget] = useState<{ wave: string; touch: number | null } | null>(null)
  const [recorded, setRecorded] = useState(false)
  const [bare, setBare] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const button = target ? (
    <Button
      type="button"
      size="sm"
      className={small}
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
    </Button>
  ) : (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="size-7 rounded-full"
      aria-label={t(copy.openWhatsapp)}
      title={t(copy.openWhatsapp)}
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
      <WhatsappIcon className="size-[18px]" />
    </Button>
  )
  const status = (
    <>
      {recorded ? <span className="text-muted-foreground text-xs">{t(copy.sentRecorded)}</span> : null}
      {bare && !target && !renderError ? <span className="text-muted-foreground text-xs">{t(copy.openedBare)}</span> : null}
      <ErrorLine error={wa.error ?? sent.error ?? renderError} />
    </>
  )
  return { button, status }
}

/** Name over what to do, and on the same line WhatsApp (then Mark sent), the draft, and ⋯ for the three hands. */
function TodayRow({ name, named, line, why, owner, companyId, isDraft, t, onChange, onFormula }: { name: string; named: boolean; line: string; why: string; owner: string; companyId: string; isDraft: boolean; t: T; onChange: () => void; onFormula?: StartFormula }) {
  const send = useSend(companyId, t, onChange)
  const body = (draftButton: React.ReactNode, draftPanel: React.ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1" title={why || undefined}>
          <p dir="auto" className={cn("truncate text-sm", named ? "font-medium" : "text-muted-foreground")}>
            {name}
          </p>
          <p dir="auto" className="text-muted-foreground truncate text-xs">
            {[line || why, owner].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {send.button}
          {draftButton}
          <RowActions companyId={companyId} t={t} size="menu" onChange={onChange} onFormula={onFormula} />
        </div>
      </div>
      {send.status}
      {draftPanel}
    </div>
  )
  return isDraft ? <DraftViewer companyId={companyId} t={t} render={body} /> : body(null, null)
}

/** One school of an approved wave: its name and segment, then WhatsApp with the approved opener and Mark sent (#548). */
function WaveSendRow({ name, named, segment, owner, companyId, t, onChange }: { name: string; named: boolean; segment: string; owner: string; companyId: string; t: T; onChange: () => void }) {
  const send = useSend(companyId, t, onChange)
  return (
    <li className="flex flex-col gap-1 py-1.5">
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span dir="auto" className={cn("min-w-0 flex-1 truncate", !named && "text-muted-foreground")}>
          {name}
        </span>
        <span className="text-muted-foreground shrink-0 text-xs">{[segment, owner].filter(Boolean).join(" · ")}</span>
        {send.button}
      </div>
      {send.status}
    </li>
  )
}

// --- wave -------------------------------------------------------------------------------------

export function WaveView({ wave, names, owners, lang, onChange }: { wave: Wave | null; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void }) {
  const t = tr(lang === "ar")
  const approve = useAction()
  if (!wave) return <Muted>{t(copy.noWave)}</Muted>
  const num = /^w(\d+)$/i.exec(wave.wave)?.[1]
  const lane = copy.lanes[wave.lane.toLowerCase() as keyof typeof copy.lanes]
  const list = (
    <ul className="divide-foreground/10 flex flex-col divide-y">
      {wave.rows.map((r) => {
        const named = !!names[r.companyId]
        const seg = copy.stageWords[r.segment.toLowerCase() as keyof typeof copy.stageWords]
        // Approved: each school is sent by hand from here until the WhatsApp sender (kun#236) takes over.
        if (wave.approved)
          return <WaveSendRow key={r.companyId} name={named ? names[r.companyId] : t(copy.unnamed)} named={named} segment={seg ? t(seg) : r.segment} owner={owners[r.companyId]?.name ?? ""} companyId={r.companyId} t={t} onChange={onChange} />
        return (
          <li key={r.companyId} className="flex min-w-0 items-baseline justify-between gap-3 py-1.5 text-sm">
            <span dir="auto" className={cn("truncate", !named && "text-muted-foreground")}>
              {named ? names[r.companyId] : t(copy.unnamed)}
            </span>
            <span className="text-muted-foreground shrink-0 text-xs">{[seg ? t(seg) : r.segment, owners[r.companyId]?.name].filter(Boolean).join(" · ")}</span>
          </li>
        )
      })}
    </ul>
  )
  return (
    <div className="flex flex-col gap-3">
      {/* One line: which wave, how it goes out, how many schools; approval on the far end (its time on hover). */}
      <div className="flex min-w-0 items-center justify-between gap-3" title={wave.createdAt ? `${t(copy.asOf)} ${asOfText(wave.createdAt)}` : undefined}>
        <p className="min-w-0 truncate text-sm">
          <span className="font-medium">
            {t(copy.wave)} <Num>{num ?? wave.wave}</Num>
          </span>
          <span className="text-muted-foreground">
            {" · "}
            {lane ? t(lane) : wave.lane} · <Num>{wave.size}</Num> {t(copy.schools)}
          </span>
        </p>
        {wave.approved ? (
          <span className="text-muted-foreground shrink-0 text-xs" title={asOfText(wave.approved.at)}>
            {t(copy.approvedBy)} <Num>{wave.approved.by}</Num>
          </span>
        ) : (
          <Button
            type="button"
            size="sm"
            className={small}
            disabled={approve.busy}
            onClick={() =>
              void approve.run(async () => {
                const done = await approveWave(wave.wave)
                onChange()
                // The home chat learns it too.
                emitChatResult({ session: null, source: "sales", title: `${t(copy.wave)} ${num ?? wave.wave} · ${t(copy.approve)}`, body: (done?.stdout ?? "").trim() || `${wave.size} ${t(copy.schools)}` })
              })
            }
          >
            {approve.busy ? t(copy.approving) : t(copy.approve)}
          </Button>
        )}
      </div>
      <ErrorLine error={approve.error} />
      {wave.previews.length === 0 ? <Muted>{t(copy.noPreview)}</Muted> : wave.previews.map((p) => <MessagePreview key={p.variantId} body={p.body} t={t} />)}
      {/* Unapproved, the schools hide behind their count; approved, they are open: that is where each one is sent. */}
      {wave.approved ? list : <SchoolsFold count={wave.rows.length} t={t}>{list}</SchoolsFold>}
    </div>
  )
}

/** The wave's message folded to one line; a tap opens it. Its blanks ({school}, {video}) read as small labelled tags. */
function MessagePreview({ body, t }: { body: string; t: T }) {
  const [open, setOpen] = useState(false)
  const parts = body.split(/(\{\w+\})/g)
  return (
    <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="bg-muted/60 w-full rounded-xl px-3 py-1.5 text-start">
      {/* The padding is the button's: on the clamped paragraph it would show a sliver of the second line. */}
      <p dir="auto" className={cn("whitespace-pre-wrap text-sm leading-relaxed", !open && "line-clamp-1")}>
        {parts.map((part, i) => {
          const key = /^\{(\w+)\}$/.exec(part)?.[1]
          if (!key) return part
          const blank = copy.blanks[key as keyof typeof copy.blanks]
          return (
            <span key={i} className="bg-foreground/10 rounded px-1 text-xs">
              {blank ? t(blank) : key}
            </span>
          )
        })}
      </p>
    </button>
  )
}

/** The school list behind its count (a tap opens it). */
function SchoolsFold({ count, t, children }: { count: number; t: T; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="text-muted-foreground hover:text-foreground w-fit text-xs">
        <Num>{count}</Num> {t(copy.schools)} {open ? "▴" : "▾"}
      </button>
      {open ? children : null}
    </div>
  )
}

/** Today's one line for a wave that still waits for its yes; a tap opens Leads › Wave. */
export function WaveWaitsLine({ wave, lang, onWave }: { wave: Wave; lang: Locale; onWave?: () => void }) {
  const text = waveLine(wave, lang === "ar")
  return onWave ? (
    <button type="button" onClick={onWave} className="text-start text-sm font-medium hover:underline">
      {text} ›
    </button>
  ) : (
    <p className="text-sm font-medium">{text}</p>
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
  const head = "text-muted-foreground text-xs"
  return (
    <div className="flex flex-col gap-4" title={metrics.asOf ? `${t(copy.asOf)} ${asOfText(metrics.asOf)}` : undefined}>
      {/* Money first, one quiet row. */}
      {metrics.cash ? (
        <ul className="grid grid-cols-3 gap-3">
          {(
            [
              [copy.collected, metrics.cash.collectedSar],
              [copy.quoted, metrics.cash.quotedSar],
              [copy.pipelineCash, metrics.cash.pipelineSar],
            ] as const
          ).map(([name, value]) => (
            <li key={name.en} className="flex min-w-0 flex-col">
              <span className={head}>{t(name)}</span>
              <span className="truncate text-sm font-medium">
                <Num>{money(value)}</Num> <span className="text-muted-foreground text-xs font-normal">{t(copy.sar)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* One line per stage: name, a thin bar, the count and the share that moved on (its interval on hover). */}
      <ul className="flex flex-col gap-1.5">
        {metrics.stages.map((s) => (
          <li key={s.id} className="flex items-center gap-3 text-sm" title={convLine(s.conv, t(copy.noSample))}>
            <span className="w-28 shrink-0 truncate">{pick(s.labelEn, s.labelAr) || s.id}</span>
            <div className="bg-muted h-1.5 min-w-0 flex-1 overflow-hidden rounded-full" dir="ltr">
              <div className="bg-foreground h-full rounded-full" style={{ width: `${barWidth(s.count, max)}%` }} />
            </div>
            <Num className="w-8 shrink-0 text-end">{s.count}</Num>
            <Num className="text-muted-foreground w-10 shrink-0 text-end text-xs">{s.conv ? pct(s.conv.rate) : "—"}</Num>
          </li>
        ))}
      </ul>
      {top ? (
        <div className="flex flex-col gap-0.5">
          <span className={head}>{t(copy.bottleneck)}</span>
          <p dir="auto" className="text-sm">
            <span className="font-medium">{label(top.stage)}</span>
            {" — "}
            {pick(top.leverEn, top.leverAr) || pick(top.leverAr, top.leverEn)}
          </p>
        </div>
      ) : null}
      {metrics.velocity.length > 0 ? (
        <div className="flex flex-col gap-1">
          <span className={head}>{t(copy.velocity)}</span>
          <ul className="flex flex-col gap-0.5 text-sm">
            {metrics.velocity.map((v) => (
              <li key={`${v.from}:${v.to}`} className="flex items-baseline justify-between gap-3" title={`n=${v.n}`}>
                <span className="truncate">
                  {label(v.from)} → {label(v.to)}
                </span>
                <span className="text-muted-foreground shrink-0">
                  {v.medianDays === null ? "—" : <><Num className="text-foreground">{v.medianDays}</Num> {t(copy.days)}</>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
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

/** "WARM" → "Interested": a CRM stage in a sales lead's words, the raw value when there is none. */
function stageWord(stage: string, t: T): string {
  const w = copy.stageWords[stage.toLowerCase() as keyof typeof copy.stageWords]
  return w ? t(w) : stage
}

// --- pipeline ---------------------------------------------------------------------------------

export function PipelineView({ lang, onFormula }: { lang: Locale; onFormula?: StartFormula }) {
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
              <span className="font-medium">{stageWord(g.stage, t)}</span>
              <Num className="text-muted-foreground text-sm">{g.companies.length}</Num>
            </div>
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm">
              {g.companies.map((c) => (
                <li key={c.id} className="flex flex-col gap-1 py-1">
                  <span dir="auto" className="truncate">
                    {c.name || c.id.slice(0, 8)}
                  </span>
                  {c.owner ? (
                    <span dir="auto" className="text-muted-foreground truncate text-xs">
                      {c.owner}
                    </span>
                  ) : null}
                  <RowActions companyId={c.id} t={t} size="small" onChange={() => setRound((n) => n + 1)} onFormula={onFormula} />
                </li>
              ))}
            </ul>
          </Card>
        </li>
      ))}
    </ul>
  )
}
