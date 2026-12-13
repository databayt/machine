"use client"

// sales — Outreach > Queue: the loop of one brand, in the Social Queue's pattern. Running or paused, then the schools that send next
// as slides; "config queue" opens the loop's numbers and the whole list (queue-manager.tsx), a slide opens its school
// (school-dialog.tsx).
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { loopConfigGet } from "../docs/loop-config"
import type { LoopDoc } from "../docs/loop-switches-pure"
import type { Origin } from "../social/morph-content"
import { Dot, ErrorLine, Muted, Pill } from "../support/parts"
import { queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { toggleOf } from "./line-pure"
import { useLineAsk } from "./line-ask"
import type { Owner } from "./owners"
import { QueueManager } from "./queue-manager"
import { QUEUE_BRANDS, brandLoop, funnelVersion, nextSends, previewOf, queueBrandOf, sinceDigest, stockCount, type NextSend, type QueueBrand } from "./queue-pure"
import { QueueSlide } from "./queue-slide"
import type { StartFormula } from "./row-actions"
import { schoolLabel } from "./school"
import { SchoolDialog } from "./school-dialog"
import { SlideRow } from "./slide-row"
import type { SalesState } from "./types"
import { useLine } from "./use-line"

/** How many schools the tab slides through; the dialog lists all. */
const SLIDES = 12

export function QueueView({ state, names, owners, lang, onChange, onFormula }: { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; onFormula?: StartFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [brand, setBrand] = useState<QueueBrand>(queueBrandOf(null))
  const [doc, setDoc] = useState<LoopDoc | null>(null)
  const [failed, setFailed] = useState(false)
  // "config queue" grows out of the card it was pressed in: the chat box, which holds the settings.
  const [manage, setManage] = useState<{ from?: Origin } | null>(null)
  const [opened, setOpened] = useState<NextSend | null>(null)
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
  const sends = nextSends(waves, Number.MAX_SAFE_INTEGER)
  const sent = state.metrics.variants.reduce((n, v) => n + v.sent, 0)
  const loop = { cfg, failed, own, line, version: funnelVersion(state.metrics.variants.map((v) => v.id)), sent: cfg ? sinceDigest(sent, cfg.digestEvery) : 0, stock: own ? stockCount(waves) : 0 }
  const data = { waves, names, owners, isAr, onChange, onFormula }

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
      {own && sends.length === 0 ? <Muted>{t(queueCopy.empty)}</Muted> : null}
      <SlideRow
        key={brand}
        items={sends.slice(0, SLIDES)}
        keyOf={(x) => x.companyId}
        isAr={isAr}
        label={t(slideCopy.queue)}
        link={t(slideCopy.configQueue)}
        onLink={(from) => setManage({ from })}
        render={(x, active) => {
          const { name, detail } = schoolLabel(x, names, owners, t)
          return <QueueSlide name={name} detail={detail} approved={x.approved} preview={previewOf(waves, x)} isAr={isAr} active={active} onOpen={() => setOpened(x)} />
        }}
      />
      {manage ? <QueueManager {...data} sends={sends} loop={loop} from={manage.from} onClose={() => setManage(null)} /> : null}
      {opened ? <SchoolDialog {...data} send={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  )
}
