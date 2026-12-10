"use client"

// sales — the waves still to approve or to finish sending: who, what they will read, Approve, then each school by hand.
import { useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { tr } from "@/components/chat/config"
import { emitChatResult } from "@/components/chat/result"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, Pill, useAction, type T } from "../support/parts"
import { approveWave } from "./actions"
import { copy, lineCopy } from "./config"
import { isStopped, waveChange } from "./line-pure"
import { useLineAsk } from "./line-ask"
import { Num, SchoolName } from "./parts"
import { asOfText, shortlist } from "./show"
import type { Owner } from "./owners"
import type { Preview, Wave } from "./types"
import { useLine } from "./use-line"
import { useSend } from "./use-send"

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

/** Every wave still to approve or to finish sending; with more than one, a tab each. */
export function WavesView({ waves, names, owners, lang, onChange }: { waves: Wave[]; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void }) {
  const t = tr(lang === "ar")
  const open = waves.filter((w) => w.open)
  const [picked, setPicked] = useState<string | null>(null)
  const wave = open.find((w) => w.wave === picked) ?? open[0]
  // The line's own Stop/Start for this wave, beside its numbers; with no line (not set up), no control, and the wave reads as before.
  const { line, act } = useLine()
  const ask = useLineAsk(act, lang)
  if (!wave) return <Muted>{t(copy.noWave)}</Muted>
  const stopped = isStopped(line, wave.wave)
  const control =
    line && (wave.approved || stopped) ? (
      <>
        {stopped ? <span className="text-muted-foreground shrink-0 text-xs">{t(lineCopy.stoppedWord)}</span> : null}
        <Pill disabled={ask.busy} onClick={() => ask.request(waveChange(line, wave.wave))}>
          {t(stopped ? lineCopy.start : lineCopy.stop)}
        </Pill>
      </>
    ) : null
  return (
    <WaveView key={wave.wave} wave={wave} names={names} owners={owners} lang={lang} onChange={onChange} control={control} after={<><ErrorLine error={ask.error} />{ask.node}</>}>
      {open.length > 1
        ? open.map((w) => (
            <button
              key={w.wave}
              type="button"
              aria-pressed={w.wave === wave.wave}
              onClick={() => setPicked(w.wave)}
              className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", w.wave === wave.wave ? "border-foreground font-medium" : "text-muted-foreground border-border")}
            >
              {t(copy.wave)} <Num>{w.number}</Num>
            </button>
          ))
        : null}
    </WaveView>
  )
}

/** One wave (`children`: the wave pills, on its first row): who, what they will read, and Approve; once approved, each school is sent by hand from its row. */
function WaveView({ wave, names, owners, lang, onChange, control, after, children }: { wave: Wave; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; control?: React.ReactNode; after?: React.ReactNode; children?: React.ReactNode }) {
  const t = tr(lang === "ar")
  const approve = useAction()
  const [more, setMore] = useState(false)
  const list = shortlist(wave.rows, wave.approved !== null, more)
  const num = wave.number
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
                <Num>{wave.sent}</Num> {t(copy.ofWord)} <Num>{wave.size}</Num> {t(copy.sentWord)}
              </>
            ) : null}
          </span>
        </p>
        {control}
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
      {after}
      {wave.approved ? null : <Muted className="text-xs">{t(copy.approveHint)}</Muted>}
      {wave.previews.length === 0 ? <Muted>{t(copy.noPreview)}</Muted> : wave.previews.map((p) => <MessagePreview key={p.variantId} preview={p} t={t} />)}
      {/* The shortlist itself: always open, it is what the yes is about. */}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {list.shown.map((r) => {
          const named = !!names[r.companyId]
          const name = named ? names[r.companyId] : t(copy.unnamed)
          const market = copy.markets[r.market as keyof typeof copy.markets]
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
