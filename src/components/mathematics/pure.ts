// mathematics — pure helpers (no React, no IPC, no config import): the contribution grid, the score, the share, and the ledger's
// hash chain. Plain relative imports with extensions so `node --test` runs them.

export interface Contributions {
  login: string
  year: number
  days: { date: string; count: number }[]
  commits: number
  issues: number
  pull_requests: number
  reviews: number
  repos: { repo: string; count: number }[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

/** The Rust command's answer, read tolerantly; null when it is not one. */
export function parseContributions(raw: unknown): Contributions | null {
  if (!isObj(raw) || !Array.isArray(raw.days)) return null
  const days = raw.days
    .filter((d): d is Record<string, unknown> => isObj(d) && typeof d.date === "string")
    .map((d) => ({ date: d.date as string, count: num(d.count) }))
  const repos = Array.isArray(raw.repos)
    ? raw.repos.filter(isObj).map((r) => ({ repo: String(r.repo ?? ""), count: num(r.count) })).filter((r) => r.repo)
    : []
  return {
    login: typeof raw.login === "string" ? raw.login : "",
    year: num(raw.year),
    days,
    commits: num(raw.commits),
    issues: num(raw.issues),
    pull_requests: num(raw.pull_requests),
    reviews: num(raw.reviews),
    repos,
  }
}

/** 0 for none, then four steps of the busiest day (GitHub's quartiles). */
export function levelOf(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || max <= 0) return 0
  const r = count / max
  return r <= 0.25 ? 1 : r <= 0.5 ? 2 : r <= 0.75 ? 3 : 4
}

export interface Cell {
  date: string
  count: number
  level: 0 | 1 | 2 | 3 | 4
}

const DAY = 86_400_000
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/**
 * The year as week columns of seven rows (Sunday first). Cells outside the year, and days after `today`, are null; days the
 * data lacks are 0. An empty `days` is an honest empty grid.
 */
export function buildWeeks(days: { date: string; count: number }[], year: number, today: string = iso(Date.now())): (Cell | null)[][] {
  const by = new Map(days.map((d) => [d.date, d.count]))
  const start = Date.UTC(year, 0, 1)
  const end = Math.min(Date.UTC(year, 11, 31), Date.parse(`${today}T00:00:00Z`))
  const max = days.reduce((m, d) => Math.max(m, d.count), 0)
  const weeks: (Cell | null)[][] = []
  let col: (Cell | null)[] = Array.from({ length: new Date(start).getUTCDay() }, () => null)
  for (let t = start; t <= Math.max(end, start); t += DAY) {
    const date = iso(t)
    const count = t > end ? 0 : (by.get(date) ?? 0)
    col.push(t > end ? null : { date, count, level: levelOf(count, max) })
    if (col.length === 7) {
      weeks.push(col)
      col = []
    }
  }
  if (col.length) {
    while (col.length < 7) col.push(null)
    weeks.push(col)
  }
  return weeks
}

/** The column index where each month first appears, for the labels over the grid. */
export function monthStarts(weeks: (Cell | null)[][]): { month: number; col: number }[] {
  const out: { month: number; col: number }[] = []
  let last = -1
  weeks.forEach((w, col) => {
    const first = w.find((c) => c)
    if (!first) return
    const month = Number(first.date.slice(5, 7)) - 1
    if (month !== last) {
      out.push({ month, col })
      last = month
    }
  })
  return out
}

export interface Weights {
  point: number
  review: number
  pullRequest: number
  issue: number
  commit: number
}

/** The score: ledger points plus the year's activity, each at its weight. Rounded to two places. */
export function score(points: number, a: Pick<Contributions, "commits" | "issues" | "pull_requests" | "reviews"> | null, w: Weights): number {
  const act = a ? a.reviews * w.review + a.pull_requests * w.pullRequest + a.issues * w.issue + a.commits * w.commit : 0
  return Math.round((points * w.point + act) * 100) / 100
}

/** Your share of a pool: points ÷ everyone's points × pool. No points anywhere, or no pool, is 0. */
export function share(mine: number, total: number, pool: number): { fraction: number; amount: number } {
  if (!(total > 0) || !(mine > 0)) return { fraction: 0, amount: 0 }
  const fraction = Math.min(1, mine / total)
  return { fraction, amount: Math.round(fraction * Math.max(0, pool) * 100) / 100 }
}

// ── the ledger's hash chain ────────────────────────────────────────────────

export const GENESIS = "0".repeat(64)

/** One closed task for one person: the fields the hash covers. */
export interface Entry {
  n: number
  issue: string
  login: string
  rate: number
  share: number
}

export interface Line extends Entry {
  hash: string
}

/** Keys in a fixed order, no spaces: the same bytes on every machine. */
export const canonical = (e: Entry): string => JSON.stringify({ n: e.n, issue: e.issue, login: e.login, rate: e.rate, share: e.share })

export async function sha256(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/** The entries of the ledger from the points summary's all-time window: one per person per task, in a fixed order. */
export function entriesOf(summary: unknown): Entry[] {
  const all = isObj(summary) && isObj(summary.all) ? summary.all : null
  const people = all && isObj(all.people) ? all.people : {}
  const rows: Omit<Entry, "n">[] = []
  for (const [login, p] of Object.entries(people)) {
    if (!isObj(p) || !Array.isArray(p.tasks)) continue
    for (const t of p.tasks) {
      if (!isObj(t) || typeof t.issue !== "string") continue
      rows.push({ issue: t.issue, login, rate: num(t.rate), share: num(t.share) })
    }
  }
  rows.sort((a, b) => a.issue.localeCompare(b.issue, "en", { numeric: true }) || a.login.localeCompare(b.login))
  return rows.map((r, i) => ({ n: i + 1, ...r }))
}

/** Chains the entries: each hash is sha256(previous hash + the entry's canonical JSON). */
export async function chain(entries: Entry[]): Promise<Line[]> {
  const out: Line[] = []
  let prev = GENESIS
  for (const e of entries) {
    prev = await sha256(prev + canonical(e))
    out.push({ ...e, hash: prev })
  }
  return out
}

/** Recomputes the chain from the lines' content; the first line whose stored hash differs is where it broke. */
export async function verify(lines: Line[]): Promise<{ ok: true; head: string } | { ok: false; n: number }> {
  let prev = GENESIS
  for (const [i, l] of lines.entries()) {
    const want = await sha256(prev + canonical({ ...l, n: l.n }))
    if (l.n !== i + 1 || l.hash !== want) return { ok: false, n: i + 1 }
    prev = want
  }
  return { ok: true, head: prev }
}
