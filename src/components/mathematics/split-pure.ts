// mathematics/split-pure — how a month's money is shared: equal parts until each salary is met, then what is left by score.
// Ported from kun's ledger (kun/.claude/scripts/ledger.mjs `split` and `byScore`); keep the two the same.

const round = (x: number) => Math.round(x * 100) / 100

/** `salaries`: name to monthly amount. Each one's part, who had their salary met, what is left above every salary, and who has none written. */
export function split(money: number, salaries: Record<string, number>): { paid: Record<string, number>; met: string[]; above: number; unwritten: string[] } {
  const paid: Record<string, number> = {}
  const met: string[] = []
  let left = Math.max(0, Number(money) || 0)
  let active = Object.keys(salaries).filter((n) => Number(salaries[n]) > 0)
  const unwritten = Object.keys(salaries).filter((n) => !(Number(salaries[n]) > 0))
  for (const n of active) paid[n] = 0
  while (active.length && left > 0) {
    const share = left / active.length
    const capped = active.filter((n) => salaries[n] <= share + 1e-9)
    if (!capped.length) {
      for (const n of active) paid[n] = share
      left = 0
      break
    }
    for (const n of capped) {
      paid[n] = salaries[n]
      left -= salaries[n]
      met.push(n)
    }
    active = active.filter((n) => !capped.includes(n))
  }
  return { paid: Object.fromEntries(Object.entries(paid).map(([k, v]) => [k, round(v)])), met, above: active.length ? 0 : round(left), unwritten }
}

/** `amount` shared by score. Nothing to share, or no score anywhere, is nobody. */
export function byScore(amount: number, scores: Record<string, number>): Record<string, number> {
  const total = Object.values(scores).reduce((a, b) => a + b, 0)
  if (!(amount > 0) || !(total > 0)) return {}
  return Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, round((amount * v) / total)]))
}
