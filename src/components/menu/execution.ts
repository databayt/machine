// execution — how the issue on the banner gets done, read from what the issue itself says: its steps (or what
// "done" means), who it was made for, when it is due, and the issues it waits for, opens up or was split into.
// Pure (node --test src/components/menu/execution.test.ts).
import type { BannerIssue } from "../tasks/issues.ts"
import { issuePrompt, parseKunLine } from "./issue-line.ts"
import { parseChecklist, type Plan, type Step } from "./plan-pure.ts"
import { stripDeptPrefix, stripToolkit } from "./toolkit.ts"

export type StepsFrom = "run" | "issue" | "acceptance" | "plan"

export interface Link {
  kind: "waits" | "opens" | "parent" | "part"
  key: string
  title: string
  url: string
}

export interface Execution {
  steps: Step[]
  from: StepsFrom | null
  /** The first step not ticked yet; -1 when every one is. */
  next: number
  /** Who the sprint made it for (`for:<name>`). */
  owner: string | null
  due: string | null
  links: Link[]
}

/** The issue's steps: the long run's, its own "## Steps", its "## Acceptance", then kun's plan for the formula. */
function stepsOf(body: string, plan: Plan | null, run: { steps: { text: string; done: boolean }[] } | null, isAr: boolean): [Step[], StepsFrom | null] {
  if (run && run.steps.length > 0) return [run.steps.map((s) => ({ text: s.text, done: s.done })), "run"]
  const own = parseChecklist(body, "steps")
  if (own.length > 0) return [own, "issue"]
  const accept = parseChecklist(body, "acceptance")
  if (accept.length > 0) return [accept, "acceptance"]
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
  run = null,
  isAr = false,
}: {
  issue: BannerIssue
  all: BannerIssue[]
  plan: Plan | null
  run?: { steps: { text: string; done: boolean }[] } | null
  isAr?: boolean
}): Execution {
  const [steps, from] = stepsOf(issue.body, plan, run, isAr)
  const owner = issue.labels.find((l) => /^for:\S/.test(l))?.slice(4) ?? null
  return { steps, from, next: steps.findIndex((s) => s.done !== true), owner, due: parseKunLine(issue.body).due, links: linksOf(issue, all) }
}

/** The chat prompt for one step of the issue. */
export const stepPrompt = (issue: BannerIssue, step: string) => `${issuePrompt(issue)}\nOnly this part: ${step}`

/** What the planner is asked when the issue is split: the title and the body a person reads. */
export const splitAsk = (issue: BannerIssue) => `${stripDeptPrefix(issue.title)}\n\n${stripToolkit(issue.body)}`.slice(0, 4000).trim()
