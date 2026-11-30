// points — pure helpers over the ledger's summary (no React, no IPC), so node can test them.

/** One person's line inside a window. */
export interface Person {
  name: string
  score: number
}

/** A window of the summary: who has what, and the total. */
export interface Win {
  people: Record<string, Person>
  total: number
}

/** What `ledger.mjs summary --json` gives, read tolerantly; a missing window is empty, no sprint is null. */
export interface Summary {
  sprint: Win | null
  month: Win
  all: Win
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)
const EMPTY: Win = { people: {}, total: 0 }

function winOf(raw: unknown): Win | null {
  if (!isObj(raw)) return null
  const people: Record<string, Person> = {}
  if (isObj(raw.people)) {
    for (const [login, p] of Object.entries(raw.people)) {
      if (!isObj(p)) continue
      people[login] = { name: typeof p.name === "string" && p.name ? p.name : login, score: num(p.score) }
    }
  }
  return { people, total: num(raw.total) }
}

/** The summary, or null when `raw` is not one (none of its three windows is there). */
export function parseSummary(raw: unknown): Summary | null {
  if (!isObj(raw)) return null
  const sprint = winOf(raw.sprint)
  const month = winOf(raw.month)
  const all = winOf(raw.all)
  if (!sprint && !month && !all) return null
  return { sprint, month: month ?? EMPTY, all: all ?? EMPTY }
}

/** One person's three numbers (0 when they are not in a window, or the login is unknown). */
export function mine(summary: Summary, login: string | null | undefined): { sprint: number; month: number; all: number } {
  const key = (login ?? "").trim().toLowerCase()
  const of = (w: Win | null): number => {
    if (!w || !key) return 0
    const hit = Object.entries(w.people).find(([l]) => l.toLowerCase() === key)
    return hit ? hit[1].score : 0
  }
  return { sprint: of(summary.sprint), month: of(summary.month), all: of(summary.all) }
}

export interface Row {
  login: string
  name: string
  sprint: number
  month: number
  all: number
}

/** Everyone in any window, most points all time first, then this month, then by name. */
export function teamRows(summary: Summary): Row[] {
  const rows = new Map<string, Row>()
  const add = (w: Win | null, field: "sprint" | "month" | "all") => {
    if (!w) return
    for (const [login, p] of Object.entries(w.people)) {
      const row = rows.get(login) ?? { login, name: p.name, sprint: 0, month: 0, all: 0 }
      row[field] = p.score
      rows.set(login, row)
    }
  }
  add(summary.all, "all")
  add(summary.month, "month")
  add(summary.sprint, "sprint")
  return [...rows.values()].sort((a, b) => b.all - a.all || b.month - a.month || a.name.localeCompare(b.name))
}

/** "1 point", "6.5 points"; Arabic with its count forms: نقطة واحدة، نقطتان، 3 نقاط، 11 نقطة. */
export function pointsText(n: number, isAr: boolean): string {
  if (!isAr) return `${n} ${n === 1 ? "point" : "points"}`
  if (n === 1) return "نقطة واحدة"
  if (n === 2) return "نقطتان"
  const r = Number.isInteger(n) ? n % 100 : -1
  return `${n} ${r >= 3 && r <= 10 ? "نقاط" : "نقطة"}`
}
