"use client"

// sales — the outreach loop's numbers for the picked brand, at the foot of the Line tab. The line's own rows (sent today, quiet
// hours, the cap) sit above them, so only what the line does not say is here; a brand with no line shows its settings instead.
import { useEffect, useState } from "react"

import { loopConfigGet } from "../docs/loop-config"
import type { LoopDoc } from "../docs/loop-switches-pure"
import { Muted, type T } from "../support/parts"
import { salesState } from "./actions"
import { lineCopy, queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { Num } from "./parts"
import { brandLoop, funnelVersion, queueBrandOf, sinceDigest, stockCount } from "./queue-pure"
import type { SalesState } from "./types"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
      <span>{label}</span>
      <span className="text-foreground">{children}</span>
    </div>
  )
}

export function LoopNumbers({ repo, t }: { repo: string; t: T }) {
  const [doc, setDoc] = useState<LoopDoc | null>(null)
  const [state, setState] = useState<SalesState | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    loopConfigGet("outreach")
      .then((d) => live && (setDoc(d), setFailed(d === null)))
      .catch(() => live && setFailed(true))
    void salesState().then((s) => live && setState(s))
    return () => {
      live = false
    }
  }, [])

  const brand = queueBrandOf(repo)
  // The sends, the stock and the line are the Hogwarts line's own; another brand has none yet.
  const own = brand === "hogwarts"
  const cfg = brandLoop(doc, brand)
  if (!cfg) return <Muted className="text-xs">{t(failed ? queueCopy.failed : queueCopy.loading)}</Muted>
  const version = funnelVersion(state?.metrics.variants.map((v) => v.id) ?? [])
  const sent = state?.metrics.variants.reduce((n, v) => n + v.sent, 0) ?? 0
  return (
    <div role="group" aria-label={t(slideCopy.loopNumbers)} className="border-foreground/10 flex flex-col gap-1.5 border-t pt-3">
      {own ? (
        state ? (
          <>
            <Row label={t(queueCopy.version)}>
              <Num>{version === null ? "—" : `v${version}`}</Num>
            </Row>
            <Row label={t(queueCopy.sinceDigest)}>
              <Num>
                {sinceDigest(sent, cfg.digestEvery)} / {cfg.digestEvery}
              </Num>
            </Row>
            <Row label={t(queueCopy.stock)}>
              <Num>
                {stockCount(state.waves)} / {cfg.stockFloor}
              </Num>
            </Row>
          </>
        ) : null
      ) : (
        <>
          <Muted className="text-xs">{t(queueCopy.noLine)}</Muted>
          <Row label={t(lineCopy.dailyCap)}>
            <Num>{cfg.dailyCap}</Num>
          </Row>
          <Row label={t(queueCopy.stock)}>
            <Num>0 / {cfg.stockFloor}</Num>
          </Row>
          {cfg.quietStart && cfg.quietEnd ? (
            <Row label={t(queueCopy.quiet)}>
              <Num>
                {cfg.quietStart} – {cfg.quietEnd}
              </Num>
            </Row>
          ) : null}
        </>
      )}
      {cfg.channels.length > 0 ? (
        <Row label={t(queueCopy.channels)}>
          <Num>{cfg.channels.join(" · ")}</Num>
        </Row>
      ) : null}
    </div>
  )
}
