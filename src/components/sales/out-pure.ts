// sales — the pure half of Going out: the lane's line, what to say when nothing goes, the lanes that wait, the clock. No DOM (node --test src/components/sales/out-pure.test.ts).
import type { LaneRow, OutLane, OutNext, OutSent, OutToday } from "./types.ts"

/** A row of either list: a message sent today, or the next one the clock would send (which has no time and no result yet). */
export type OutRow = OutSent | OutNext

/** "2 of 3 sent today" / "أُرسل 2 من 3 اليوم"; a lane with no limit says how many went. */
export function sentLine(lane: Pick<OutLane, "sentToday" | "cap">, isAr: boolean): string {
  if (lane.cap > 0) return isAr ? `أُرسل ${lane.sentToday} من ${lane.cap} اليوم` : `${lane.sentToday} of ${lane.cap} sent today`
  return isAr ? `أُرسل ${lane.sentToday} اليوم` : `${lane.sentToday} sent today`
}

/** The email clock's own words for why nothing goes; empty while it sends or says nothing. */
export const whyWaits = (lane: Pick<OutLane, "status">): string => (lane.status && lane.status.do !== "send" ? lane.status.why : "")

/** Whether a person must act before anything goes from this lane. */
export const needsPerson = (lane: Pick<OutLane, "status">): boolean => lane.status?.needsPerson === true

/** The lanes the Queue knows that send nothing yet and are not in the out list: those that wait for a list, and those that wait for a person. */
export function waitingLanes(rows: LaneRow[] | null, out: Pick<OutLane, "brand" | "lane">[]): { list: LaneRow[]; person: LaneRow[] } {
  const shown = new Set(out.map((l) => `${l.brand}/${l.lane}`))
  const rest = (rows ?? []).filter((r) => !shown.has(`${r.brand}/${r.id}`))
  return { list: rest.filter((r) => r.state === "waiting-for-list"), person: rest.filter((r) => r.state === "waiting-for-person") }
}

/** The lanes that wait for nothing (they send, or are set aside) and still have no line in the out list: never silently missing. */
export function otherLanes(rows: LaneRow[] | null, out: Pick<OutLane, "brand" | "lane">[]): LaneRow[] {
  const shown = new Set(out.map((l) => `${l.brand}/${l.lane}`))
  return (rows ?? []).filter((r) => !shown.has(`${r.brand}/${r.id}`) && r.state !== "waiting-for-list" && r.state !== "waiting-for-person")
}

/** "3 lanes wait for a list" / "1 lane waits for a list". */
export function waitWords(n: number, what: "list" | "person", isAr: boolean): string {
  if (isAr) {
    const lanes = n === 1 ? "مسار واحد ينتظر" : n === 2 ? "مساران ينتظران" : n <= 10 ? `${n} مسارات تنتظر` : `${n} مسارًا ينتظر`
    return `${lanes} ${what === "list" ? "قائمة" : "شخصًا"}`
  }
  return `${n} ${n === 1 ? "lane waits" : "lanes wait"} for a ${what === "list" ? "list" : "person"}`
}

/** Every company id the out list names, once, for one name lookup. */
export const outIds = (out: OutToday | null): string[] => [...new Set((out?.lanes ?? []).flatMap((l) => [...l.sent, ...l.next].map((r) => r.companyId)))].sort()

/** "14:05" in this computer's own time zone; Latin digits in both languages; empty for a time that does not parse. */
export function localTime(iso: string | null | undefined): string {
  const at = iso ? Date.parse(iso) : Number.NaN
  return Number.isNaN(at) ? "" : new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at)
}

/** The opener's brand for the text lookup: the lane's own brand. */
export const rowBrand = (lane: Pick<OutLane, "brand">): string => lane.brand

/** First message or follow-up, by the row's kind. */
export const isFollowup = (r: Pick<OutRow, "kind">): boolean => r.kind === "followup"

export interface OutItem {
  lane: Pick<OutLane, "brand" | "lane" | "channel">
  row: OutRow
}

/** The rows of every lane in two lists: what was sent today (the latest first) and what comes next (in the order the clock would send them). */
export function flatRows(out: OutToday | null): { sent: OutItem[]; next: OutItem[] } {
  const lanes = out?.lanes ?? []
  const pick = (of: (l: OutLane) => OutRow[]): OutItem[] => lanes.flatMap((lane) => of(lane).map((row) => ({ lane, row })))
  const at = (i: OutItem) => timeOf(i.row)
  return { sent: pick((l) => l.sent).sort((a, b) => at(b).localeCompare(at(a))), next: pick((l) => l.next) }
}

/** When a row was sent; empty for a row that is still to go. */
export const timeOf = (r: OutRow): string => ("at" in r ? r.at : "")

/** How a sent row ended: `sent`, `failed` or `bounced`; empty for a row that is still to go. */
export const resultOf = (r: OutRow): string => ("status" in r ? r.status : "")
