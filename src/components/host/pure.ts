// host — the notice's words and its hide rule. Pure (node --test src/components/host/pure.test.ts).
import type { HostNotice } from "./types.ts"

export type Problem = "disk" | "memory" | "battery"

const words: Record<Problem, { en: string; ar: string }> = {
  disk: { en: "low disk space", ar: "مساحة القرص قليلة" },
  memory: { en: "low memory", ar: "الذاكرة ممتلئة" },
  battery: { en: "low battery", ar: "البطارية ضعيفة" },
}

const isProblem = (p: string): p is Problem => p in words

/** One quiet line for every problem, naming the heaviest agent when memory is one of them. */
export function noticeLine(n: HostNotice, isAr: boolean): string {
  const parts = n.problems.filter(isProblem).map((p) => {
    const w = isAr ? words[p].ar : words[p].en
    if (p === "disk" && n.free_disk_gb != null) return `${w} (${n.free_disk_gb.toFixed(1)} GB)`
    if (p === "battery" && n.battery_pct != null) return `${w} (${n.battery_pct}%)`
    return w
  })
  if (parts.length === 0) return ""
  let line = parts.join(isAr ? "، " : ", ")
  if (n.problems.includes("memory") && n.heaviest) {
    const h = `${n.heaviest.name} ${n.heaviest.rss_mb} MB`
    line += isAr ? ` — الأثقل: ${h}` : ` — heaviest: ${h}`
  }
  return line
}

/**
 * What to show given the problems the person already hid. A hidden notice stays hidden until the problems
 * clear; a problem that was not hidden before brings it back. `hidden` is the next value to store.
 */
export function visibility(problems: string[], hidden: string[]): { show: boolean; hidden: string[] } {
  if (problems.length === 0) return { show: false, hidden: [] }
  const kept = hidden.filter((h) => problems.includes(h))
  return { show: problems.some((p) => !kept.includes(p)), hidden: kept }
}
