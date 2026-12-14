// sales — the pure half of the outreach Queue: the brands, what a brand's loop config says, which schools send next, and the counts
// the loop keeps (sends since the last digest, the funnel version). No DOM, no network (node --test src/components/sales/queue-pure.test.ts).
import type { LoopDoc } from "../docs/loop-switches-pure.ts"
import type { LineState, Preview, Wave, WaveRow } from "./types.ts"

/** The brands the outreach loop serves, in the order they are served. */
export const QUEUE_BRANDS = ["hogwarts", "mkan", "kun", "databayt"] as const
export type QueueBrand = (typeof QUEUE_BRANDS)[number]
export const DEFAULT_BRAND: QueueBrand = "hogwarts"
export const queueBrandOf = (b: string | null | undefined): QueueBrand => QUEUE_BRANDS.find((x) => x === b) ?? DEFAULT_BRAND

/** One brand's loop settings as the Queue shows them. `channels` are the networks that are on. */
export interface BrandLoop {
  stockFloor: number
  digestEvery: number
  dailyCap: number
  quietStart: string
  quietEnd: string
  channels: string[]
  /** kun's version of the config row (it moves on every save). */
  configVersion: number
}

const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d)
const text = (v: unknown): string => (typeof v === "string" ? v : "")

/** The loop config of one brand; null when there is no document. A brand the config does not list has no channels on. */
export function brandLoop(doc: LoopDoc | null, brand: string): BrandLoop | null {
  if (!doc) return null
  const n = doc.config.numbers
  const networks = doc.config.brands[brand]?.networks ?? {}
  return {
    stockFloor: num(n.stockFloor, 0),
    digestEvery: Math.max(1, num(n.digestEvery, 10)),
    dailyCap: num(n.dailyCap, 0),
    quietStart: text(n.quietStart),
    quietEnd: text(n.quietEnd),
    channels: Object.entries(networks).filter(([, v]) => v.on).map(([k]) => k),
    configVersion: doc.version,
  }
}

/** Sends since the last digest, out of `every`: the sends so far, counted after each full group of `every`. */
export function sinceDigest(totalSent: number, every: number): number {
  const e = Math.max(1, Math.floor(every))
  return Math.max(0, Math.floor(totalSent)) % e
}

/** The funnel version the variants name: the highest `vN` at the end of a variant id (`opener-v2` is 2); null when none says. */
export function funnelVersion(variantIds: string[]): number | null {
  let best: number | null = null
  for (const id of variantIds) {
    const m = /(?:^|[-_.])v(\d{1,3})$/i.exec(id.trim())
    if (m) best = Math.max(best ?? 0, Number(m[1]))
  }
  return best
}

/** One school waiting to be sent to. */
export interface NextSend {
  companyId: string
  market: string
  /** Its list is approved, so the person can send it; otherwise it only waits. */
  approved: boolean
  /** The list it waits in, and which opener it gets there. */
  wave: string
  variantId: string
}

/** The schools not yet sent, in the order they will go: approved lists first, each in its own order; at most `limit`. */
export function nextSends(waves: Wave[], limit = 12): NextSend[] {
  const open = waves.filter((w) => w.open)
  const ordered = [...open.filter((w) => w.approved), ...open.filter((w) => !w.approved)]
  const out: NextSend[] = []
  const seen = new Set<string>()
  for (const w of ordered) {
    for (const r of w.rows as WaveRow[]) {
      if (r.sent || seen.has(r.companyId)) continue
      seen.add(r.companyId)
      out.push({ companyId: r.companyId, market: r.market, approved: w.approved !== null, wave: w.wave, variantId: r.variantId })
    }
  }
  return out.slice(0, Math.max(0, limit))
}

/** The message a school will read: its list's body for its variant; null when the templates were not read. */
export const previewOf = (waves: Wave[], send: Pick<NextSend, "wave" | "variantId">): Preview | null => waves.find((w) => w.wave === send.wave)?.previews.find((p) => p.variantId === send.variantId) ?? null

/** How many ready schools wait, against the floor the loop keeps. */
export const stockCount = (waves: Wave[]): number => nextSends(waves, Number.MAX_SAFE_INTEGER).length

/** Whether a send is allowed right now by the line: not paused and under today's cap (the quiet hours are the line's own clock). */
export const canSendNow = (line: LineState | null): boolean => !!line && !line.paused && line.sentToday < line.dailyCap

/** What the Queue tab draws for a brand's lane; `none`: the lane has no records in the app yet. */
export type LaneBody = "schools" | "sponsors" | "funding" | "tenants" | "brokers" | "businesses" | "none"

export function laneBody(brand: QueueBrand, lane: string): LaneBody {
  // The funding board names only Hogwarts and Databayt (and the founder) as beneficiaries.
  if (lane === "sponsors" || lane === "funding") return brand === "hogwarts" || brand === "databayt" ? lane : "none"
  if (brand === "hogwarts" && lane === "schools") return "schools"
  if (brand === "mkan" && (lane === "tenants" || lane === "brokers")) return lane
  if (brand === "databayt" && lane === "businesses") return "businesses"
  return "none"
}

/** The funding board's programmes that belong to one lane of one brand: sponsors apart from the rest. */
export const programsOf = <P extends { beneficiary: string | null; type: string }>(programs: P[], brand: QueueBrand, lane: "sponsors" | "funding"): P[] =>
  programs.filter((p) => p.beneficiary === brand.toUpperCase() && (p.type === "SPONSOR") === (lane === "sponsors"))
