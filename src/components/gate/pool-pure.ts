// gate — the autocomplete pool: what completes the line under the caret, and what the empty box suggests.
// One owner for the ranking (frequency x recency x same department); Rust only supplies the candidates.
// Pure (node --test src/components/gate/pool.test.ts).
import type { PoolEntry } from "./types.ts"

const DAY_MS = 86_400_000
/** An entry loses half its weight every this many days. */
export const HALF_LIFE_DAYS = 30
/** A prompt must have been sent at least this often to be suggested on the empty box. */
export const SUGGEST_MIN_COUNT = 2

/** frequency x recency x same-department, with a whole prompt a little above a phrase. */
export function rank(e: PoolEntry, dept: string, nowMs: number): number {
  const freq = 1 + Math.log(Math.max(1, e.count))
  const t = e.last ? Date.parse(e.last) : NaN
  const age = Number.isFinite(t) ? Math.max(0, nowMs - t) / DAY_MS : HALF_LIFE_DAYS
  const recency = 0.5 ** (age / HALF_LIFE_DAYS)
  const same = e.dept === dept ? 2 : e.dept === "" ? 1 : 0.4
  return freq * recency * same * (e.kind === "prompt" ? 1.5 : 1)
}

const lc = (s: string) => s.toLowerCase()

/** What `gram` adds after `prefix`, when the prefix ends in its first words (the last one may be half typed). */
function gramTail(prefix: string, gram: string): string | null {
  const endsSpace = /\s$/.test(prefix)
  const P = lc(prefix).split(/\s+/).filter(Boolean)
  const G = gram.split(/\s+/).filter(Boolean)
  const g = G.map(lc)
  for (let k = Math.min(g.length, P.length); k >= 1; k--) {
    const tail = P.slice(-k)
    if (!tail.slice(0, -1).every((w, i) => w === g[i])) continue
    const last = tail[k - 1]!
    if (endsSpace) {
      if (last === g[k - 1] && k < g.length) return G.slice(k).join(" ")
    } else if (g[k - 1]!.startsWith(last) && (k > 1 || last.length >= 2)) {
      const rest = G[k - 1]!.slice(last.length)
      const more = G.slice(k)
      const out = rest + (more.length ? ` ${more.join(" ")}` : "")
      if (out) return out
    }
  }
  return null
}

/** What `entry` would add after `prefix`, or null. */
export function tailOf(prefix: string, entry: PoolEntry): string | null {
  const p = prefix.replace(/^\s+/, "")
  if (p.trim().length < 2 || p.startsWith("/")) return null
  if (entry.kind === "prompt") {
    if (entry.text.length > p.length && lc(entry.text).startsWith(lc(p))) return entry.text.slice(p.length)
    return null
  }
  return gramTail(p, entry.text)
}

/** The best completions of the line, best first, each different. */
export function complete(prefix: string, entries: PoolEntry[], dept: string, nowMs: number, limit = 1): { completion: string; score: number }[] {
  const best = new Map<string, number>()
  for (const e of entries) {
    const tail = tailOf(prefix, e)
    if (!tail) continue
    const s = rank(e, dept, nowMs)
    if (s > (best.get(tail) ?? -1)) best.set(tail, s)
  }
  return [...best.entries()]
    .map(([completion, score]) => ({ completion, score }))
    .sort((a, b) => b.score - a.score || a.completion.length - b.completion.length || a.completion.localeCompare(b.completion))
    .slice(0, limit)
}

/** The prompts to suggest on an empty box: this department's own, repeated, best first. */
export function topPrompts(entries: PoolEntry[], dept: string, nowMs: number, n = 3, minCount = SUGGEST_MIN_COUNT): string[] {
  const seen = new Set<string>()
  return entries
    .filter((e) => e.kind === "prompt" && e.dept === dept && e.count >= minCount)
    .sort((a, b) => rank(b, dept, nowMs) - rank(a, dept, nowMs) || a.text.localeCompare(b.text))
    .filter((e) => (seen.has(lc(e.text)) ? false : (seen.add(lc(e.text)), true)))
    .slice(0, n)
    .map((e) => e.text)
}
