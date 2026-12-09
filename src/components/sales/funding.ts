// sales — the funding board's own words: the statuses a person may set, how near a deadline is, the sections by name order and the link to open.
import type { FundingProgram } from "./types.ts"

/** The statuses a person may move a program to, in the order it travels (the Rust side refuses any other). */
export const FUNDING_STATUSES = ["PREPARING", "SUBMITTED", "INTERVIEW", "ACCEPTED", "REJECTED", "CLAIMED"] as const
export type FundingStatus = (typeof FUNDING_STATUSES)[number]
/** A deadline this close (in days) wears the warning tone. */
export const DEADLINE_WARN_DAYS = 14
const DAY_MS = 86_400_000

export interface DeadlineInfo {
  /** `rolling`: no deadline; `past`: it has gone; `soon`: within [`DEADLINE_WARN_DAYS`]; `later`: further off. */
  kind: "rolling" | "past" | "soon" | "later"
  days: number | null
}

/** Whole days from `now` to the deadline (today = 0, yesterday = -1); a missing or unreadable date is rolling. */
export function deadlineInfo(iso: string | null | undefined, now: Date): DeadlineInfo {
  const at = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(at)) return { kind: "rolling", days: null }
  const days = Math.floor(at / DAY_MS) - Math.floor(now.getTime() / DAY_MS)
  return { kind: days < 0 ? "past" : days <= DEADLINE_WARN_DAYS ? "soon" : "later", days }
}

/** Whether a deadline gets the warning tone: close, or already gone. */
export const isUrgent = (d: DeadlineInfo): boolean => d.kind === "soon" || d.kind === "past"

/** "2026-12-20T12:00:00.000Z" → "2026-12-20". */
export const dayText = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : iso)

/** Wave programs first, then the earliest deadline, no deadline last; name and id keep it steady (the Rust order). */
export function sortPrograms(programs: FundingProgram[]): FundingProgram[] {
  return [...programs].sort(
    (a, b) =>
      Number(b.inWave) - Number(a.inWave) ||
      (a.deadline && b.deadline ? (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0) : a.deadline ? -1 : b.deadline ? 1 : 0) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  )
}

export interface FundingSections {
  wave: FundingProgram[]
  eligible: FundingProgram[]
  review: FundingProgram[]
}

/** This wave; then every other program that is eligible or already being worked; then those still to review. Not-eligible ones are left out. */
export function fundingSections(programs: FundingProgram[]): FundingSections {
  const sorted = sortPrograms(programs)
  return {
    wave: sorted.filter((p) => p.inWave),
    eligible: sorted.filter((p) => !p.inWave && p.status !== "TO_REVIEW" && p.status !== "NOT_ELIGIBLE"),
    review: sorted.filter((p) => !p.inWave && p.status === "TO_REVIEW"),
  }
}

/** The link to open for a program: the apply link, else its page; none when it has neither. */
export const openLink = (p: Pick<FundingProgram, "applyUrl" | "programUrl">): string | null => p.applyUrl ?? p.programUrl
