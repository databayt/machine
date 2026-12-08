"use client"

// social — what a send said, inside the post dialog: per channel (a failed one keeps its reason), or the links for the approver.
import { useState } from "react"

import { tr } from "@/components/chat/config"

import { Dot, ErrorLine, Pill } from "../support/parts"
import { copy } from "./config"
import { Num } from "./parts"
import { labelOf } from "./pure"
import type { ChannelOutcome, ReviewResult } from "./types"

export type Outcome = { kind: "sent"; ok: boolean; results: ChannelOutcome[] } | { kind: "review"; review: ReviewResult } | { kind: "note"; text: string }

export function OutcomeView({ o, channels, isAr }: { o: Outcome; channels: { id: string; label: { en: string; ar: string } }[]; isAr: boolean }) {
  const t = tr(isAr)
  const [copied, setCopied] = useState<string | null>(null)
  if (o.kind === "note") return <p className="text-sm">{o.text}</p>
  if (o.kind === "sent") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{t(o.ok ? copy.sentOk : copy.sentPartial)}</p>
        <ul className="flex flex-col gap-0.5">
          {o.results.map((r) => (
            <li key={r.channel} className="flex items-center gap-2 text-sm">
              <Dot tone={r.ok ? "ok" : "fail"} />
              <span>{labelOf(channels, r.channel, isAr)}</span>
              {r.error ? (
                <span dir="auto" className="text-destructive min-w-0 text-xs">
                  {r.error}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">
        {t(copy.reviewLinks)} · {t(o.review.delivered ? copy.reviewDelivered : copy.reviewNotDelivered)}
      </p>
      {o.review.deliveryError ? <ErrorLine error={o.review.deliveryError} /> : null}
      <ul className="flex flex-col gap-1">
        {(o.review.links ?? []).map((l) => (
          <li key={l.channel} className="flex items-center gap-2 text-sm">
            <span className="shrink-0">{labelOf(channels, l.channel, isAr)}</span>
            <Num className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{l.url}</Num>
            <Pill onClick={() => void navigator.clipboard?.writeText(l.url).then(() => setCopied(l.channel))}>{t(copied === l.channel ? copy.copied : copy.copy)}</Pill>
          </li>
        ))}
      </ul>
    </div>
  )
}
