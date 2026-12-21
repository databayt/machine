"use client"

// sales — the pieces of Going out: one lane's line, and one row of the two lists with the message behind a click.
import type { T } from "../support/parts"
import { Dot } from "../support/parts"
import { QUEUE_BRANDS } from "../docs/stations/department/sales-outreach-queue"
import { outCopy } from "./out-config"
import { type OutRow, localTime, needsPerson, resultOf, sentLine, timeOf, whyWaits } from "./out-pure"
import { whyWords } from "./out-why"
import { Num, SchoolName } from "./parts"
import { schoolName } from "./show"
import type { OutLane } from "./types"

/** "Hogwarts · Schools": the Queue's own titles, the ids when it does not know the lane. */
export function laneTitle(brand: string, lane: string, t: T): string {
  const b = QUEUE_BRANDS.find((x) => x.id === brand)
  const a = b?.audiences.find((x) => x.id === lane)
  return `${b ? t(b.title) : brand} · ${a ? t(a.title) : lane}`
}

/** A lane: channel, on or off, how many went of how many may, why nothing goes, and a clear mark when a person must act. */
export function LaneCard({ lane, t, isAr }: { lane: OutLane; t: T; isAr: boolean }) {
  const why = whyWords(whyWaits(lane), isAr)
  const person = needsPerson(lane)
  const channel = outCopy.channels[lane.channel]
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-2">
        <Dot tone={lane.on === true ? "ok" : "none"} />
        <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
          {laneTitle(lane.brand, lane.lane, t)}
        </span>
        <span className="text-muted-foreground shrink-0 text-xs">{[channel ? t(channel) : lane.channel, lane.on === null ? t(outCopy.unknown) : t(lane.on ? outCopy.on : outCopy.off)].join(" · ")}</span>
      </div>
      <p className="text-muted-foreground ps-4 text-xs">
        <Num>{sentLine(lane, isAr)}</Num>
        {lane.ready > 0 ? ` · ${lane.ready} ${t(outCopy.ready)}` : ""}
      </p>
      {why ? (
        <p className="text-muted-foreground ps-4 text-xs">
          <bdi>{why}</bdi>
        </p>
      ) : null}
      {person ? (
        <p className="ps-4 text-xs font-semibold">
          <span role="img" aria-label={t(outCopy.needsPerson)} className="bg-destructive me-1.5 inline-block size-1.5 rounded-full align-middle" />
          {t(outCopy.needsPerson)}
        </p>
      ) : null}
    </div>
  )
}

type RowProps = { row: OutRow; name: string | undefined; t: T; open: boolean; text: string | null | undefined; onToggle: () => void }

/** One school: its name (a dash while unknown), the message id (a click shows the text), first message or follow-up, and the time. */
export function OutRowLine({ row, name, t, open, text, onToggle }: RowProps) {
  const at = timeOf(row)
  const status = resultOf(row)
  const bad = status === "failed" || status === "bounced"
  return (
    <li className="py-1.5 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <SchoolName name={name ? schoolName(name, t(outCopy.noName)) : t(outCopy.noName)} muted={!name} />
        <button type="button" aria-expanded={open} title={t(outCopy.showText)} onClick={onToggle} className="text-muted-foreground hover:text-foreground shrink-0 text-xs underline-offset-2 hover:underline">
          <Num>{row.variant}</Num>
        </button>
        <span className="text-muted-foreground shrink-0 text-xs">{t(row.kind === "followup" ? outCopy.followup : outCopy.opener)}</span>
        {bad ? <span className="text-destructive shrink-0 text-xs">{t(status === "failed" ? outCopy.failedSend : outCopy.bounced)}</span> : null}
        {at ? <Num className="text-muted-foreground shrink-0 text-xs">{localTime(at)}</Num> : null}
      </div>
      {open ? (
        <p dir="auto" className="bg-foreground/5 mt-1 rounded-md p-2 text-xs whitespace-pre-wrap">
          {text === undefined ? t(outCopy.textLoading) : (text ?? t(outCopy.textMissing))}
        </p>
      ) : null}
    </li>
  )
}
