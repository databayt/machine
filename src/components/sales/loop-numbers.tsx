"use client"

// sales — the outreach loop's numbers for one brand: what "config queue" says above its list.
import { Muted, type T } from "../support/parts"
import { lineCopy, queueCopy } from "./config"
import { Num } from "./parts"
import type { BrandLoop } from "./queue-pure"
import type { LineState } from "./types"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
      <span>{label}</span>
      <span className="text-foreground">{children}</span>
    </div>
  )
}

export type LoopFacts = {
  cfg: BrandLoop | null
  failed: boolean
  /** The brand with a line of its own: only it has a version, sends and stock. */
  own: boolean
  line: LineState | null | undefined
  version: number | null
  sent: number
  stock: number
}

export function LoopNumbers({ cfg, failed, own, line, version, sent, stock, t }: LoopFacts & { t: T }) {
  if (!cfg) return <Muted className="text-xs">{t(failed ? queueCopy.failed : queueCopy.loading)}</Muted>
  return (
    <div className="flex flex-col gap-1.5">
      {own ? (
        <>
          <Row label={t(queueCopy.version)}>
            <Num>{version === null ? "—" : `v${version}`}</Num>
          </Row>
          <Row label={t(queueCopy.sinceDigest)}>
            <Num>
              {sent} / {cfg.digestEvery}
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
          {stock} / {cfg.stockFloor}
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
  )
}
