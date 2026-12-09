// mathematics — the score and the share: the arithmetic over inputs the page holds (the points summary's totals come from the points
// feature, the weights and the pool from config.ts), so it stays here rather than in a round trip.
import type { Contributions } from "./types.ts"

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
