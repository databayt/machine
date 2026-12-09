// mathematics — the ledger's hash chain over the points summary the page holds. Plain relative imports with extensions so `node --test` runs them.

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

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
