// jobs — the pure half: how the list is sorted, grouped, counted and told (no React, no IPC, so node can test it).
import type { Copy } from "../chat/config.ts"
import { copy } from "./config.ts"
import type { Job } from "./types.ts"

/** The platforms, in the order the screen lists them. Anything else follows, in the order it came. */
export const PLATFORMS = ["launchd", "hermes", "gh", "cf"] as const

export type Tone = "red" | "amber" | "green" | "gray" | "blue"

/** The dot a job wears: red is broken, amber needs a look or is running, green is fine, blue is paused, gray is unjudged. */
export function toneOf(j: Pick<Job, "state">): Tone {
  switch (j.state) {
    case "red":
      return "red"
    case "warn":
    case "stale":
    case "running":
      return "amber"
    case "ok":
      return "green"
    case "paused":
      return "blue"
    default:
      return "gray"
  }
}

/** Sort rank: red, then needs a person, then stale and warn, running, paused, unknown, and ok last. */
export function rankOf(j: Pick<Job, "state" | "needsHuman">): number {
  if (j.state === "red") return 0
  if (j.needsHuman) return 1
  if (j.state === "stale" || j.state === "warn") return 2
  if (j.state === "running") return 3
  if (j.state === "paused") return 4
  if (j.state === "ok") return 6
  return 5
}

/** The worst first; within a rank by key, so the order never jumps between refreshes. */
export const byRank = (a: Job, b: Job): number => rankOf(a) - rankOf(b) || a.key.localeCompare(b.key)

export interface Group {
  platform: string
  jobs: Job[]
}

/** The jobs by platform in [`PLATFORMS`] order (unknown platforms after), each group sorted by [`byRank`]; empty groups are left out. */
export function groupJobs(jobs: Job[]): Group[] {
  const seen = new Set<string>(PLATFORMS)
  const extra = [...new Set(jobs.map((j) => j.platform).filter((p) => !seen.has(p)))]
  return [...PLATFORMS, ...extra]
    .map((platform) => ({ platform, jobs: jobs.filter((j) => j.platform === platform).sort(byRank) }))
    .filter((g) => g.jobs.length > 0)
}

export interface Counts {
  red: number
  paused: number
  total: number
}

export const countJobs = (jobs: Job[]): Counts => ({
  red: jobs.filter((j) => j.state === "red").length,
  paused: jobs.filter((j) => j.state === "paused").length,
  total: jobs.length,
})

/** "5 red · 2 paused · 118 jobs": a count of nothing is left out, the total always stays. */
export function summary(c: Counts, isAr: boolean): string {
  const t = (k: Copy) => (isAr ? k.ar : k.en)
  return [c.red > 0 && `${c.red} ${t(copy.red)}`, c.paused > 0 && `${c.paused} ${t(copy.paused)}`, `${c.total} ${t(copy.jobs)}`].filter(Boolean).join(" · ")
}

export const jobByKey = (jobs: Job[], key: string | null): Job | null => (key ? (jobs.find((j) => j.key === key) ?? null) : null)

/** The group's own label; a platform kun adds later shows as written. */
export function platformLabel(platform: string, isAr: boolean): string {
  const c = (copy as Record<string, Copy | undefined>)[platform]
  return c && PLATFORMS.includes(platform as (typeof PLATFORMS)[number]) ? (isAr ? c.ar : c.en) : platform
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
]

/** "in 2 hours" / "3 days ago", in the page's language; empty for no time or one that does not parse. */
export function relative(iso: string | null | undefined, now: number, isAr: boolean): string {
  const at = iso ? Date.parse(iso) : Number.NaN
  if (Number.isNaN(at)) return ""
  const diff = at - now
  const fmt = new Intl.RelativeTimeFormat(isAr ? "ar" : "en", { numeric: "auto" })
  for (const [unit, ms] of UNITS) if (Math.abs(diff) >= ms) return fmt.format(Math.round(diff / ms), unit)
  return fmt.format(0, "minute")
}

/** The schedule and, when known, when it fires next: `Mon 09:30 · in 2 days`. */
export function whenLine(j: Pick<Job, "schedule" | "next">, now: number, isAr: boolean): string {
  const next = relative(j.next, now, isAr)
  return [j.schedule, next].filter(Boolean).join(" · ")
}

/** The detail's address: `?item=<key>` (the key encoded). */
export const itemHref = (lang: string, key: string): string => `/${lang}/jobs/?item=${encodeURIComponent(key)}`

/** The result line for an action. */
export function doneLine(verb: "run" | "pause" | "resume" | "reschedule" | "mode", isAr: boolean): string {
  const c = verb === "run" ? copy.doneRun : verb === "pause" ? copy.donePause : verb === "reschedule" ? copy.doneTime : verb === "mode" ? copy.doneMode : copy.doneResume
  return isAr ? c.ar : c.en
}

/** A time of day as `HH:MM`, 00:00 to 23:59 (the same rule as Rust's `valid_time`). */
export const validTime = (time: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)

/** Whether the row can be moved: a launchd job that reports its daily time (an older kun reports none). */
export const canReschedule = (j: Pick<Job, "platform" | "time">): boolean => j.platform === "launchd" && typeof j.time === "string" && validTime(j.time)

/** The time the screen may send: valid and not the one it already has. */
export const timeChange = (j: Pick<Job, "time">, next: string): string | null => (validTime(next) && next !== j.time ? next : null)

export type Mode = "auto" | "time" | "interval"
const MODES: readonly Mode[] = ["auto", "time", "interval"]

/** The modes a row offers: its own list, else time + interval for a launchd job, none for any other platform. */
export function modesOf(j: Pick<Job, "platform" | "modes">): Mode[] {
  const own = (j.modes ?? []).filter((m): m is Mode => (MODES as readonly string[]).includes(m))
  if (own.length > 0) return own
  return j.platform === "launchd" ? ["time", "interval"] : []
}

/** Whether `value` fits `mode`: auto takes none, time is `HH:MM`, interval is a whole number of hours, 1 to 24 (Rust's `mode_words`). */
export function validMode(mode: string, value?: string | null): boolean {
  if (mode === "auto") return value == null || value === ""
  if (mode === "time") return validTime(value ?? "")
  if (mode === "interval") return /^\d{1,2}$/.test(value ?? "") && Number(value) >= 1 && Number(value) <= 24
  return false
}

/** The one line a job's schedule reads as: `Auto · waiting: on battery`, `Daily at 08:00` or `Every 4 hours`; empty when unknown. */
export function scheduleLine(j: Pick<Job, "mode" | "at" | "every" | "time" | "waiting">, isAr: boolean): string {
  const t = (c: Copy) => (isAr ? c.ar : c.en)
  if (j.mode === "auto") return [t(copy.autoWord), j.waiting].filter(Boolean).join(" · ")
  if (j.mode === "interval" && j.every) return t(copy.everyHours).replace("{n}", String(j.every))
  const at = j.mode === "time" ? (j.at ?? j.time) : null
  return at ? `${t(copy.dailyAt)} ${at}` : ""
}
