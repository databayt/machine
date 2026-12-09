// sales — how a school and a figure read on screen: names, ids, dates, the shortlist's fold. Intl and the page's own state, so these stay here.
import type { Company, Opened, SalesState } from "./types.ts"

/** 12000 → "12,000"; Latin digits in both languages, so a figure reads the same everywhere. */
export const money = (n: number): string => Math.round(n).toLocaleString("en-US")

/** "2026-12-02T07:00:00Z" → "2026-12-02 07:00"; a value that is not a date shows as it is. */
export function asOfText(iso: string | null | undefined): string {
  if (!iso) return "—"
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso
}

/** A website-chat lead is stored as "Chatbot · <the email or phone they typed>": the app never shows the contact. */
export const schoolName = (name: string, chat: string): string => (/^chatbot\s*·/i.test(name) ? chat : name)

/** id → name from a list of companies. */
export function nameMap(companies: Company[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of companies) out[c.id] = c.name
  return out
}

/** A school's name, or the start of its id while the CRM has not answered (never a blank). */
export const nameOf = (names: Record<string, string>, id: string): string => names[id] || id.slice(0, 8)

/** The distinct company ids a state names (today and the wave), for one name lookup. */
export function idsOf(state: SalesState): string[] {
  return [...new Set([...state.today.rows.map((r) => r.companyId), ...state.waves.flatMap((w) => w.rows.map((r) => r.companyId))])]
}

/** True once the funnel file holds at least one stage. */
export const hasMetrics = (state: SalesState): boolean => state.metrics.stages.length > 0

/** The text of an error a command rejected with. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "string" ? e : "error")

/** What "Mark sent" records after a WhatsApp opened with a wave text: its wave and touch; none when the chat opened bare. */
export function sentTarget(o: Pick<Opened, "withText" | "wave" | "touch">): { wave: string; touch: number | null } | null {
  return o.withText && o.wave ? { wave: o.wave, touch: o.touch } : null
}

/** Schools shown before "Read more"; a list of one more than this shows whole (a button for one row is silly). */
export const SHORTLIST_FIRST = 3
/**
 * The shortlist's rows as they are shown: once the wave is approved the schools not yet sent come first (the folded list is then the next ones to send), in their own order;
 * folded to the first few unless opened or short. `hidden` is how many a "Read more" would add.
 */
export function shortlist<T extends { sent: boolean }>(rows: T[], approved: boolean, open: boolean): { shown: T[]; hidden: number } {
  const ordered = approved ? [...rows.filter((r) => !r.sent), ...rows.filter((r) => r.sent)] : rows
  const folds = ordered.length > SHORTLIST_FIRST + 1
  return open || !folds ? { shown: ordered, hidden: 0 } : { shown: ordered.slice(0, SHORTLIST_FIRST), hidden: ordered.length - SHORTLIST_FIRST }
}
