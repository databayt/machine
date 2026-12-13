"use client"

// support — one case's trace (the stations the loop passed, no message text) and the files that go with its reply.
import { useEffect, useState } from "react"
import { Paperclip } from "lucide-react"

import { supportAttachments, supportTrace } from "./actions"
import { copy } from "./config"
import { Card, Muted, word, type T } from "./parts"
import { attachLabel, stationMs, traceTime } from "./view"
import type { Attachment, Case, TraceLine } from "./types"

/** The timeline from the loop's trace file: the time, the station, its one-word outcome, and what it took. Quiet when there is none. */
export function Trace({ c, t }: { c: Case; t: T }) {
  const [lines, setLines] = useState<TraceLine[] | null>(null)
  useEffect(() => {
    let live = true
    void supportTrace(c.id).then((l) => live && setLines(l))
    return () => {
      live = false
    }
    // The brain, the answer and the follow-up each write a line: read again when the case moved.
  }, [c.id, c.updatedAt, c.queue, c.brainAt])
  if (lines === null) return null
  return (
    <Card>
      <span className="text-muted-foreground text-sm">{t(copy.traceTitle)}</span>
      {lines.length === 0 ? (
        <Muted className="text-xs">{t(copy.traceNone)}</Muted>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {lines.map((l, i) => (
            <li key={`${l.at}-${i}`} className="flex min-w-0 items-baseline gap-2 text-sm">
              <span dir="ltr" className="text-muted-foreground w-12 shrink-0 text-xs tabular-nums">
                {traceTime(l)}
              </span>
              <span className="shrink-0">{word(copy.stations, l.station, t)}</span>
              <span dir="auto" className="text-muted-foreground min-w-0 truncate text-xs">
                {[l.outcome, l.reason, stationMs(l.ms), l.model].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

/** The files and links the verdict would send after the text (read-only); nothing when it has none. */
export function Attachments({ c, t }: { c: Case; t: T }) {
  const [list, setList] = useState<Attachment[]>([])
  useEffect(() => {
    let live = true
    void supportAttachments(c.id).then((l) => live && setList(l))
    return () => {
      live = false
    }
  }, [c.id, c.brainAt, c.updatedAt])
  if (list.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{t(copy.attachTitle)}</span>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {list.map((a) => (
          <li key={`${a.kind}-${a.slug}`} className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
            <Paperclip aria-hidden className="size-3.5" />
            <span>{word(copy.attachKinds, a.kind, t)}</span>
            <bdi dir="ltr">{attachLabel(a)}</bdi>
          </li>
        ))}
      </ul>
    </div>
  )
}
