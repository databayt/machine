"use client"

// sales — Outreach > Queue: the loop of one brand. Its state (running or paused, the funnel version, sends since the last digest, the cap and
// quiet hours) from kun's loop config and the line, and the schools that send next. Bare: no title, the gear's tab is the name.
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { loopConfigGet } from "../docs/loop-config"
import type { LoopDoc } from "../docs/loop-switches-pure"
import { Dot, ErrorLine, Muted, Pill, type T } from "../support/parts"
import { copy, lineCopy, queueCopy } from "./config"
import { toggleOf } from "./line-pure"
import { useLineAsk } from "./line-ask"
import { Num, SchoolName } from "./parts"
import { QUEUE_BRANDS, brandLoop, funnelVersion, nextSends, queueBrandOf, sinceDigest, stockCount, type QueueBrand } from "./queue-pure"
import type { Owner } from "./owners"
import type { SalesState } from "./types"
import { useLine } from "./use-line"
import { useSend } from "./use-send"

/** One school that sends next: with a list that is approved it opens WhatsApp with the approved opener, then Mark sent. */
function NextRow({ name, named, detail, companyId, approved, t, onChange }: { name: string; named: boolean; detail: string; companyId: string; approved: boolean; t: T; onChange: () => void }) {
  const send = useSend(companyId, t, onChange)
  return (
    <li className="flex flex-col gap-1 py-1.5">
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <SchoolName name={name} muted={!named} />
        <span className="text-muted-foreground shrink-0 text-xs">{approved ? detail : [detail, t(queueCopy.waitsApproval)].filter(Boolean).join(" · ")}</span>
        {approved ? send.button : null}
      </div>
      {approved ? send.status : null}
    </li>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
      <span>{label}</span>
      <span className="text-foreground">{children}</span>
    </div>
  )
}

export function QueueView({ state, names, owners, lang, onChange }: { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void }) {
  const t = tr(lang === "ar")
  const [brand, setBrand] = useState<QueueBrand>(queueBrandOf(null))
  const [doc, setDoc] = useState<LoopDoc | null>(null)
  const [failed, setFailed] = useState(false)
  const { line, act } = useLine()
  const ask = useLineAsk(act, lang)

  useEffect(() => {
    let live = true
    loopConfigGet("outreach")
      .then((d) => live && (setDoc(d), setFailed(d === null)))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])

  const cfg = brandLoop(doc, brand)
  // The sends, the stock and the line are the Hogwarts line's own files; another brand has none yet, so it shows its settings and no stock.
  const own = brand === "hogwarts"
  const waves = own ? state.waves : []
  const next = nextSends(waves)
  const sent = state.metrics.variants.reduce((n, v) => n + v.sent, 0)
  const version = funnelVersion(state.metrics.variants.map((v) => v.id))

  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {QUEUE_BRANDS.map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={b === brand}
            onClick={() => setBrand(b)}
            className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", b === brand ? "border-foreground font-medium" : "text-muted-foreground border-border")}
          >
            {t(queueCopy.brands[b])}
          </button>
        ))}
      </div>
      <ErrorLine error={ask.error} />
      {own && line ? (
        <div className="flex min-w-0 items-center gap-2">
          <Dot tone={line.paused ? "run" : "ok"} />
          <span className="me-auto font-medium">{t(line.paused ? queueCopy.paused : queueCopy.running)}</span>
          <Pill disabled={ask.busy} onClick={() => ask.request(toggleOf(line))}>
            {t(line.paused ? queueCopy.resume : queueCopy.pause)}
          </Pill>
        </div>
      ) : own ? null : (
        <Muted className="text-xs">{t(queueCopy.noLine)}</Muted>
      )}
      {ask.node}
      {cfg ? (
        <div className="flex flex-col gap-1.5">
          {own ? (
            <>
              <Row label={t(queueCopy.version)}>
                <Num>{version === null ? "—" : `v${version}`}</Num>
              </Row>
              <Row label={t(queueCopy.sinceDigest)}>
                <Num>
                  {sinceDigest(sent, cfg.digestEvery)} / {cfg.digestEvery}
                </Num>
              </Row>
              {line ? (
                <Row label={t(queueCopy.today)}>
                  <Num>
                    {line.sentToday} / {line.dailyCap}
                  </Num>
                </Row>
              ) : null}
            </>
          ) : (
            <Row label={t(lineCopy.dailyCap)}>
              <Num>{cfg.dailyCap}</Num>
            </Row>
          )}
          <Row label={t(queueCopy.stock)}>
            <Num>
              {own ? stockCount(waves) : 0} / {cfg.stockFloor}
            </Num>
          </Row>
          {cfg.quietStart && cfg.quietEnd ? (
            <Row label={t(queueCopy.quiet)}>
              <Num>
                {cfg.quietStart} – {cfg.quietEnd}
              </Num>
            </Row>
          ) : null}
          {cfg.channels.length > 0 ? (
            <Row label={t(queueCopy.channels)}>
              <Num>{cfg.channels.join(" · ")}</Num>
            </Row>
          ) : null}
        </div>
      ) : (
        <Muted className="text-xs">{t(failed ? queueCopy.failed : queueCopy.loading)}</Muted>
      )}
      <span className="text-muted-foreground text-xs">{t(queueCopy.next)}</span>
      {next.length === 0 ? (
        <Muted>{t(queueCopy.empty)}</Muted>
      ) : (
        <ul className="divide-foreground/10 flex flex-col divide-y">
          {next.map((r) => {
            const named = !!names[r.companyId]
            const market = copy.markets[r.market as keyof typeof copy.markets]
            const detail = [market ? t(market) : "", owners[r.companyId]?.name].filter(Boolean).join(" · ")
            return <NextRow key={r.companyId} name={named ? names[r.companyId] : t(copy.unnamed)} named={named} detail={detail} companyId={r.companyId} approved={r.approved} t={t} onChange={onChange} />
          })}
        </ul>
      )}
    </div>
  )
}
