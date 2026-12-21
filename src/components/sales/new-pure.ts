// sales — the pure half of New today: the day switch, the sources line, the rows shown, the jobs that find leads. No DOM (node --test src/components/sales/new-pure.test.ts).
import type { L } from "../gear/pure.ts"
import type { JobSpec } from "./jobs.ts"
import type { NewBrand, NewRow } from "./types.ts"

export const DAYS = [1, 7, 14] as const
export type Days = (typeof DAYS)[number]

/** The jobs that find leads, and what a person calls them if the settings do not list one. */
export const LEAD_JOBS: { key: string; label: L }[] = [
  { key: "sales-daily", label: { en: "Daily lead search", ar: "بحث العملاء اليومي" } },
  { key: "sales-businesses", label: { en: "Businesses", ar: "الشركات" } },
  { key: "sales-hosts", label: { en: "Hosts", ar: "المضيفون" } },
  { key: "sales-weekly", label: { en: "Weekly lead search", ar: "بحث العملاء الأسبوعي" } },
]

/** The lead jobs as the screen draws them: the settings' own spec (label and confirm text) when it lists the job, else the fallback with no confirm. */
export function leadJobSpecs(settings: JobSpec[]): JobSpec[] {
  return LEAD_JOBS.map((j) => settings.find((s) => s.key === j.key) ?? { key: j.key, label: j.label, confirm: null })
}

/** "facebook 12 · directory 4": the most first, ties by name. */
export function sourcesText(bySource: { source: string; n: number }[]): string {
  return [...bySource].sort((a, b) => b.n - a.n || a.source.localeCompare(b.source)).map((s) => `${s.source} ${s.n}`).join(" · ")
}

/** "Riyadh · facebook": the city when known, then the source. */
export const rowMeta = (r: Pick<NewRow, "city" | "source">): string => [r.city, r.source].filter(Boolean).join(" · ")

export const ROWS_FIRST = 5

/** The rows shown: the first few, or all; `hidden` is how many a "Show all" adds (a list of one more than the first few shows whole). */
export function shownRows<T>(rows: T[], open: boolean): { shown: T[]; hidden: number } {
  return open || rows.length <= ROWS_FIRST + 1 ? { shown: rows, hidden: 0 } : { shown: rows.slice(0, ROWS_FIRST), hidden: rows.length - ROWS_FIRST }
}

/** Whether a brand brought nothing and did not fail: the screen says so plainly. */
export const isNothing = (b: Pick<NewBrand, "total" | "error">): boolean => b.total === 0 && !b.error
