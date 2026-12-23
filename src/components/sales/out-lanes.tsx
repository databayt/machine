"use client"

// sales — the lanes of Sending: each one's line, and folded under it who sends it, its last progress, its next step and its switch. It reads the lanes on
// its own, so a switch can still be turned off when the day's sending list cannot be read.
import type { Locale } from "@/components/local/config"

import { Fold } from "../gear/fold"
import type { T } from "../support/parts"
import type { JobSpec } from "./jobs"
import { LaneFacts } from "./lane-facts"
import { laneOf } from "./lanes-pure"
import { outCopy } from "./out-config"
import { LaneCard, laneTitle } from "./out-parts"
import { otherLanes, waitWords, waitingLanes } from "./out-pure"
import type { LaneRow, OutLane } from "./types"

type Props = { out: OutLane[]; rows: LaneRow[] | null; jobs: JobSpec[]; lang: Locale; t: T }

export function OutLanes({ out, rows, jobs, lang, t }: Props) {
  const isAr = lang === "ar"
  const waits = waitingLanes(rows, out)
  const others = otherLanes(rows, out)
  const facts = (r: LaneRow) => <LaneFacts row={r} lang={lang} jobs={jobs} />
  const named = (r: LaneRow) => (
    <li key={`${r.brand}/${r.id}`}>
      <Fold label={<span dir="auto">{laneTitle(r.brand, r.id, t)}</span>}>{facts(r)}</Fold>
    </li>
  )
  const waiting = (list: LaneRow[], what: "list" | "person") =>
    list.length > 0 ? (
      <Fold label={waitWords(list.length, what, isAr)}>
        <ul className="ps-3">{list.map(named)}</ul>
      </Fold>
    ) : null
  return (
    <div className="flex flex-col gap-1">
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {out.map((lane) => {
          const row = laneOf(rows, lane.brand, lane.lane)
          return (
            <li key={`${lane.brand}/${lane.lane}/${lane.channel}`} className="py-2 first:pt-0 last:pb-0">
              <LaneCard lane={lane} t={t} isAr={isAr} />
              {row ? (
                <Fold label={t(outCopy.control)} className="ps-4 text-xs">
                  {facts(row)}
                </Fold>
              ) : null}
            </li>
          )
        })}
        {others.map(named)}
      </ul>
      {waiting(waits.person, "person")}
      {waiting(waits.list, "list")}
    </div>
  )
}
