// execution — how the issue on the banner gets done, read from what the issue itself says: what "done"
// means (or its steps), who it was made for, when it is due, and the issues it waits for, opens up or was split into.
// Pure (node --test src/components/menu/execution.test.ts).
import type { BannerIssue } from "../tasks/issues.ts"
import { parseKunLine } from "./issue-line.ts"
import { parseChecklist, type Plan, type Step } from "./plan-pure.ts"
import { stripDeptPrefix } from "./toolkit.ts"

export type StepsFrom = "issue" | "acceptance" | "plan"

export interface Link {
  kind: "waits" | "opens" | "parent" | "part"
  key: string
  title: string
  url: string
}

export interface Execution {
  steps: Step[]
  from: StepsFrom | null
  /** Who the sprint made it for (`for:<name>`). */
  owner: string | null
  due: string | null
  links: Link[]
}

/** What the card states: the issue's "## Acceptance", else its own "## Steps", else kun's plan for the formula. */
function stepsOf(body: string, plan: Plan | null, isAr: boolean): [Step[], StepsFrom | null] {
  const accept = parseChecklist(body, "acceptance")
  if (accept.length > 0) return [accept, "acceptance"]
  const own = parseChecklist(body, "steps")
  if (own.length > 0) return [own, "issue"]
  const lines = plan?.steps.length ? plan.steps : (plan?.stages ?? []).map((s) => (isAr ? s.label.ar : s.label.en) || s.key)
  return lines.length > 0 ? [lines.map((text) => ({ text, done: null })), "plan"] : [[], null]
}

/** The issues of the lane tied to this one, the ones it waits for first. Only open ones are known: a closed one no longer blocks. */
export function linksOf(issue: BannerIssue, all: BannerIssue[]): Link[] {
  const mine = parseKunLine(issue.body)
  const out: Link[] = []
  const seen = new Set([issue.key])
  const add = (kind: Link["kind"], i: BannerIssue) => {
    if (seen.has(i.key)) return
    seen.add(i.key)
    out.push({ kind, key: i.key, title: stripDeptPrefix(i.title), url: i.url })
  }
  const lines = all.map((i) => ({ i, kun: parseKunLine(i.body) }))
  for (const { i, kun } of lines) if (kun.task && mine.after.includes(kun.task)) add("waits", i)
  for (const { i, kun } of lines) if (kun.parent === issue.key) add("part", i)
  for (const { i, kun } of lines) if (mine.task && kun.after.includes(mine.task)) add("opens", i)
  for (const { i } of lines) if (mine.parent === i.key) add("parent", i)
  return out
}

export function execution({
  issue,
  all,
  plan,
  isAr = false,
}: {
  issue: BannerIssue
  all: BannerIssue[]
  plan: Plan | null
  isAr?: boolean
}): Execution {
  const [steps, from] = stepsOf(issue.body, plan, isAr)
  const owner = issue.labels.find((l) => /^for:\S/.test(l))?.slice(4) ?? null
  return { steps, from, owner, due: parseKunLine(issue.body).due, links: linksOf(issue, all) }
}

/** The steps as one paragraph: each line a sentence, closed with a full stop when it has no ending of its own. */
export const paragraph = (steps: Step[]): string =>
  steps
    .map((s) => s.text.trim().replace(/[;,،؛]$/, ""))
    .filter(Boolean)
    .map((s) => (/[.!?؟…:]$/.test(s) ? s : `${s}.`))
    .join(" ")
