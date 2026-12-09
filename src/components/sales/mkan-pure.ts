// sales — the pure half of the Mkan tabs (funnel, viewings, brokers): which source draws which feed, and how a feed is read.
// kun passes mkan's masked feed on; every field is read defensively, so a missing one is a blank, never a crash.
export const MKAN_FEEDS = ["funnel", "viewings", "brokers"] as const
export type MkanFeed = (typeof MKAN_FEEDS)[number]

/** The feed a gear tab source draws (`mkan-funnel`, `mkan-viewings`, `mkan-brokers`), or null. */
export const mkanFeedOfSource = (source: string | null): MkanFeed | null => {
  const feed = source?.startsWith("mkan-") ? source.slice(5) : null
  return MKAN_FEEDS.find((f) => f === feed) ?? null
}

/** A bar's width in percent of the biggest count; a row with any count shows at least 2%. (The funnel's own bars come from Rust; the Mkan feeds are read here.) */
export function barWidth(count: number, max: number): number {
  if (max <= 0 || count <= 0) return 0
  return Math.max(2, Math.round((count / max) * 100))
}

export interface MkanFunnelRow {
  stage: string
  count7: number
  count30: number
  /** 0..1, or null when there is no data. */
  conv: number | null
  medianWait: string
}
export interface MkanFunnel {
  rows: MkanFunnelRow[]
  math: string
  act: string | null
}
export interface MkanViewing {
  day: "today" | "tomorrow"
  time: string
  home: string
  area: string
  broker: string
  /** "•••123" or "". */
  tenant: string
}
export interface MkanSilent {
  home: string
  broker: string
  askedAt: string
  hours: number
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {})
const str = (v: unknown): string => (typeof v === "string" ? v : "")
const int = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0)
const rowsOf = (raw: unknown): Record<string, unknown>[] => (Array.isArray(rec(raw).rows) ? (rec(raw).rows as unknown[]).map(rec) : [])

export function parseFunnel(raw: unknown): MkanFunnel {
  const r = rec(raw)
  return {
    rows: rowsOf(raw).map((x) => ({ stage: str(x.stage), count7: int(x.count7), count30: int(x.count30), conv: typeof x.conv === "number" && Number.isFinite(x.conv) ? x.conv : null, medianWait: str(x.medianWait) })),
    math: str(r.math),
    act: str(r.act) || null,
  }
}

export function parseViewings(raw: unknown): MkanViewing[] {
  return rowsOf(raw).map((x) => ({ day: x.day === "tomorrow" ? "tomorrow" : "today", time: str(x.time), home: str(x.home), area: str(x.area), broker: str(x.broker), tenant: str(x.tenant) }))
}

export function parseBrokers(raw: unknown): MkanSilent[] {
  return rowsOf(raw).map((x) => ({ home: str(x.home), broker: str(x.broker), askedAt: str(x.askedAt), hours: int(x.hours) }))
}

/** "30 h" under two days, then "3 d": how long a broker has been silent. */
export const waitedText = (hours: number): string => (hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} d`)

/** 0.256 → "26%"; null → "-". */
export const convText = (conv: number | null): string => (conv === null ? "-" : `${Math.round(conv * 100)}%`)
