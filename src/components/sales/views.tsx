"use client"

// sales — the five views, content only: cards for what you open, buttons for what you do.
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { tr, type Copy } from "@/components/chat/config"
import { emitChatResult } from "@/components/chat/result"
import type { Locale } from "@/components/local/config"

import { Card, ErrorLine, Muted, Pill, useAction, type T } from "../support/parts"
import { approveWave, logTouch, openWhatsapp, salesPipeline } from "./actions"
import { copy } from "./config"
import { asOfText, barWidth, convLine, errorText, groupByStage, marketOf, money, openWaves, rateLine, rowsAtStep, schoolName, sentIn, sentTarget, shortlist, sortRows, stepRate, waveNumber } from "./pure"
import { DraftViewer, RowActions, type StartFormula } from "./row-actions"
import type { Owner } from "./pure"
import type { Company, Metrics, Preview, SalesState, Today, TodayRow as TodayRowData, Wave } from "./types"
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
  const rows = mine.filter(sortRows(today.rows))
  return (
    <div className="flex flex-col gap-2">
      {mine.owners.length > 1 ? <MineBar mine={mine} t={t} /> : null}
      {rows.length === 0 ? <Muted>{t(copy.noToday)}</Muted> : null}
      {namesError && rows.length > 0 ? (
        <p dir="auto" className="text-muted-foreground text-xs">
          {t(copy.namesFailed)} {errorText(namesError)}
        </p>
      ) : null}
      <PeopleList rows={rows} names={names} owners={owners} lang={lang} onChange={onChange} onFormula={onFormula} />
      <AsOf iso={today.asOf} t={t} />
    </div>
  )
}

/** One compact row per school, hairlines between: the list stays short enough for the menu. */
function PeopleList({ rows, names, owners, lang, onChange, onFormula }: { rows: TodayRowData[]; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; onFormula?: StartFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const pick = lt(isAr)
  return (
    <ul className="divide-foreground/10 flex flex-col divide-y">
      {rows.map((r) => {
        const why = pick(r.whyEn, r.whyAr) || pick(r.whyAr, r.whyEn)
        return (
          <li key={`${r.kind}:${r.companyId}`} className="py-2 first:pt-0 last:pb-0">
            <TodayRow
              name={schoolName(names[r.companyId] ?? "", t(copy.fromChat)) || t(copy.unnamed)}
              named={!!names[r.companyId]}
              line={todoLine(r.kind, r.stage, why, t)}
              why={why}
              owner={owners[r.companyId]?.name || t(copy.noOwner)}
              companyId={r.companyId}
              isDraft={r.kind === "draft"}
              t={t}
              onChange={onChange}
              onFormula={onFormula}
            />
          </li>
        )
      })}
    </ul>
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

/** "On trial · Next step 23 days late": the stage, then what to do. A worked school says what the CRM knows about its next step. */
function todoLine(kind: string, stage: string, why: string, t: T): string {
  const stageWord = copy.stageWords[stage.toLowerCase() as keyof typeof copy.stageWords]
  const todo = copy.todo[kind as keyof typeof copy.todo]
  return [stageWord ? t(stageWord) : "", kind === "warm" && why ? why : todo ? t(todo) : ""].filter(Boolean).join(" · ")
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
          <p className={cn("truncate text-sm", named ? "font-medium" : "text-muted-foreground")}>
            <bdi>{name}</bdi>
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

/** One school of an approved wave: WhatsApp with the approved opener, then Mark sent (#548); a sent one only says so. */
function WaveSendRow({ name, named, detail, sent, companyId, t, onChange }: { name: string; named: boolean; detail: string; sent: boolean; companyId: string; t: T; onChange: () => void }) {
  const send = useSend(companyId, t, onChange)
  return (
    <li className="flex flex-col gap-1 py-1.5">
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <SchoolName name={name} muted={!named || sent} />
        <span className="text-muted-foreground shrink-0 text-xs">{sent ? t(copy.sentWord) : detail}</span>
        {sent ? null : send.button}
      </div>
      {sent ? null : send.status}
    </li>
  )
}

/** A name in its own direction, at the row's edge in both languages. */
function SchoolName({ name, muted }: { name: string; muted: boolean }) {
  return (
    <span className={cn("min-w-0 flex-1 truncate", muted && "text-muted-foreground")}>
      <bdi>{name}</bdi>
    </span>
  )
}

// --- waves ------------------------------------------------------------------------------------

/** Every wave still to approve or to finish sending; with more than one, a tab each. */
export function WavesView({ waves, names, owners, lang, onChange }: { waves: Wave[]; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void }) {
  const t = tr(lang === "ar")
  const open = openWaves(waves)
  const [picked, setPicked] = useState<string | null>(null)
  const wave = open.find((w) => w.wave === picked) ?? open[0]
  if (!wave) return <Muted>{t(copy.noWave)}</Muted>
  return (
    <WaveView key={wave.wave} wave={wave} names={names} owners={owners} lang={lang} onChange={onChange}>
      {open.length > 1
        ? open.map((w) => (
            <button
              key={w.wave}
              type="button"
              aria-pressed={w.wave === wave.wave}
              onClick={() => setPicked(w.wave)}
              className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", w.wave === wave.wave ? "border-foreground font-medium" : "text-muted-foreground border-border")}
            >
              {t(copy.wave)} <Num>{waveNumber(w.wave)}</Num>
            </button>
          ))
        : null}
    </WaveView>
  )
}

/** One wave (`children`: the wave pills, on its first row): who, what they will read, and Approve; once approved, each school is sent by hand from its row. */
function WaveView({ wave, names, owners, lang, onChange, children }: { wave: Wave; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; children?: React.ReactNode }) {
  const t = tr(lang === "ar")
  const approve = useAction()
  const [more, setMore] = useState(false)
  const list = shortlist(wave.rows, wave.approved !== null, more)
  const num = waveNumber(wave.wave)
  const lane = copy.lanes[wave.lane.toLowerCase() as keyof typeof copy.lanes]
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2" title={wave.createdAt ? `${t(copy.asOf)} ${asOfText(wave.createdAt)}` : undefined}>
        {children}
        <p className="me-auto min-w-0 truncate text-sm">
          <span className="font-medium">
            <Num>{wave.size}</Num> {t(copy.schools)}
          </span>
          <span className="text-muted-foreground">
            {" · "}
            {lane ? t(lane) : wave.lane}
            {wave.approved ? (
              <>
                {" · "}
                <Num>{sentIn(wave)}</Num> {t(copy.ofWord)} <Num>{wave.size}</Num> {t(copy.sentWord)}
              </>
            ) : null}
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
            className="h-8 shrink-0 rounded-full px-4 text-sm"
            disabled={approve.busy}
            onClick={() =>
              void approve.run(async () => {
                const done = await approveWave(wave.wave)
                onChange()
                // The home chat learns it too.
                emitChatResult({ session: null, source: "sales", title: `${t(copy.wave)} ${num} · ${t(copy.approve)}`, body: (done?.stdout ?? "").trim() || `${wave.size} ${t(copy.schools)}` })
              })
            }
          >
            {approve.busy ? t(copy.approving) : t(copy.approve)}
          </Button>
        )}
      </div>
      <ErrorLine error={approve.error} />
      {wave.approved ? null : <Muted className="text-xs">{t(copy.approveHint)}</Muted>}
      {wave.previews.length === 0 ? <Muted>{t(copy.noPreview)}</Muted> : wave.previews.map((p) => <MessagePreview key={p.variantId} preview={p} t={t} />)}
      {/* The shortlist itself: always open, it is what the yes is about. */}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {list.shown.map((r) => {
          const named = !!names[r.companyId]
          const name = named ? names[r.companyId] : t(copy.unnamed)
          const market = copy.markets[marketOf(r.segment) as keyof typeof copy.markets]
          const detail = [market ? t(market) : "", owners[r.companyId]?.name].filter(Boolean).join(" · ")
          if (wave.approved) return <WaveSendRow key={r.companyId} name={name} named={named} detail={detail} sent={r.sent} companyId={r.companyId} t={t} onChange={onChange} />
          return (
            <li key={r.companyId} className="flex min-w-0 items-baseline justify-between gap-3 py-1.5 text-sm">
              <SchoolName name={name} muted={!named} />
              <span className="text-muted-foreground shrink-0 text-xs">{detail}</span>
            </li>
          )
        })}
      </ul>
      {list.hidden > 0 || more ? (
        <button type="button" aria-expanded={more} className="text-muted-foreground self-start text-sm underline-offset-2 hover:underline" onClick={() => setMore((o) => !o)}>
          {more ? (
            t(copy.showLess)
          ) : (
            <>
              {t(copy.readMore)} · <Num>{list.hidden}</Num>
            </>
          )}
        </button>
      ) : null}
    </div>
  )
}

/** What a school gets: the video beside the text, as one row. The text is whole; its blanks ({school}, {video}) read as small labelled tags. */
function MessagePreview({ preview, t }: { preview: Preview; t: T }) {
  const { body, video, lang } = preview
  const filled = (text: string) =>
    text.split(/(\{\w+\})/g).map((part, i) => {
      const key = /^\{(\w+)\}$/.exec(part)?.[1]
      if (!key) return part
      const blank = copy.blanks[key as keyof typeof copy.blanks]
      return (
        <span key={i} className="bg-foreground/10 rounded px-1 text-xs">
          {blank ? t(blank) : key}
        </span>
      )
    })
  return (
    <div className="flex items-start gap-3">
      {video ? (
        <video
          controls
          playsInline
          preload="none"
          poster={video.poster ?? undefined}
          src={video.url}
          aria-label={t(copy.videoLabel)}
          className="bg-muted aspect-[9/16] w-34 shrink-0 rounded-xl object-cover"
        />
      ) : null}
      {/* Its blank lines are drawn as small gaps, so the whole text fits beside the video. */}
      <div dir={lang === "ar" ? "rtl" : lang === "en" ? "ltr" : "auto"} className={cn("bg-muted/60 min-w-0 flex-1 space-y-1.5 rounded-xl px-3 py-2 text-start text-sm leading-5", video && "min-h-[15.1rem]")}>
        {body.split(/\n{2,}/).map((p, i) => (
          <p key={i} className="whitespace-pre-wrap">
            {filled(p)}
          </p>
        ))}
      </div>
    </div>
  )
}

// --- funnel -----------------------------------------------------------------------------------

/** The line from "ready" to "paying": a count and a share per step, its schools one tap away, the next thing to do on its step, then the math. */
export function FunnelView({ state, names, owners, lang, onChange, onFormula, onWave }: { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; onFormula?: StartFormula; onWave?: () => void }) {
  const t = tr(lang === "ar")
  const [open, setOpen] = useState<string | null>(null)
  const line = state.metrics.line
  if (!line) return <Muted>{t(copy.noNumbers)}</Muted>
  const max = Math.max(...line.steps.map((s) => s.count))
  const waves = openWaves(state.waves)
  const head = "text-muted-foreground text-xs"
  const facts: [Copy, string, string?][] = [
    [copy.perSale, `${line.assumed ? "~" : ""}${money(line.perPaying)}`],
    [copy.allBring, `~${line.expectedPaying}`],
    [copy.yearly, `~${money(line.expectedSar)}`, t(copy.sar)],
  ]
  return (
    <div className="flex flex-col gap-4" title={state.metrics.asOf ? `${t(copy.asOf)} ${asOfText(state.metrics.asOf)}` : undefined}>
      <ul className="flex flex-col">
        {line.steps.map((s) => {
          const word = copy.steps[s.id as keyof typeof copy.steps]
          const people = rowsAtStep(state.today.rows, s.id)
          const isOpen = open === s.id && people.length > 0
          const act = s.id === "shortlist" && waves.length > 0 && onWave ? t(waves.some((w) => !w.approved) ? copy.review : copy.sendThem) : null
          const cells = (
            <>
              <span className="w-28 shrink-0 truncate text-start">{word ? t(word) : s.id}</span>
              <span className="bg-muted h-2 min-w-0 flex-1 overflow-hidden rounded-full">
                <span className="bg-foreground block h-full rounded-full" style={{ width: `${barWidth(s.count, max)}%` }} />
              </span>
              <Num className="w-10 shrink-0 text-end font-medium">{s.count}</Num>
            </>
          )
          const row = "flex h-8 min-w-0 flex-1 items-center gap-3 text-sm"
          return (
            <li key={s.id}>
              <div className="flex items-center gap-3">
                {people.length > 0 ? (
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)} className={row}>
                    {cells}
                  </button>
                ) : (
                  <div className={row}>{cells}</div>
                )}
                <span className="flex w-16 shrink-0 justify-end" title={s.rate ? convLine(s.rate, t(copy.noSample)) : undefined}>
                  {act ? (
                    <Button type="button" size="sm" className={small} onClick={onWave}>
                      {act}
                    </Button>
                  ) : (
                    <Num className={head}>{stepRate(s)}</Num>
                  )}
                </span>
              </div>
              {isOpen ? (
                <div className="border-border my-1 ms-1 border-s ps-3">
                  <PeopleList rows={people} names={names} owners={owners} lang={lang} onChange={onChange} onFormula={onFormula} />
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      <ul className="grid grid-cols-3 gap-3">
        {facts.map(([name, value, unit]) => (
          <li key={name.en} className="flex min-w-0 flex-col">
            <span className={cn(head, "truncate")}>{t(name)}</span>
            <span className="truncate text-sm font-medium">
              <Num>{value}</Num> {unit ? <span className={cn(head, "font-normal")}>{unit}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className={head}>
        {t(copy.sources)}: {t(copy.fromWave)} <Num>{line.fromWave}</Num> · {t(copy.fromChat)} <Num>{line.fromChat}</Num> · {t(copy.fromPeople)} <Num>{line.fromPeople}</Num>
        {line.assumed ? (
          <>
            <br />
            {t(copy.estimate)}
          </>
        ) : null}
      </p>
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
