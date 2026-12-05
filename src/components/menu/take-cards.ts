// take-cards — the four "how to take this issue" cards under the banner. Pure (node --test).
//
// Every candidate (route, repositories, skills & agents, context, steps, brainstorm) gets a score: a base for
// what it is, plus how well its text fits the issue (issue-rank's weights) halved. The best four are kept and
// shown in a fixed order, so the row reads the same from one issue to the next.
import { issueWeights, relevance } from "./issue-rank.ts"
import { collectKit, type KitItem } from "./issue-kit.ts"
import { issuePrompt, type KunLine } from "./issue-line.ts"
import { parseSteps, type Plan, type PlanRoute } from "./plan-pure.ts"
import { ALIAS_FACTOR, ALIASES, top } from "./relevant.ts"
import type { ToolkitItem } from "./toolkit.ts"
import type { Workflow } from "./workflow-card.tsx"

export type CardKind = "route" | "repos" | "skills" | "context" | "steps" | "brainstorm"

export interface RouteCard {
  kind: "route"
  score: number
  label: { en: string; ar: string }
  /** `lane · model · effort`, missing parts left out. */
  meta: string
  agent: string
  mode: string
}
export interface ReposCard {
  kind: "repos"
  score: number
  repos: { repo: string; blocks: string[] }[]
}
export interface SkillsCard {
  kind: "skills"
  score: number
  chips: string[]
}
export interface ContextCard {
  kind: "context"
  score: number
  items: KitItem[]
}
export interface StepsCard {
  kind: "steps"
  score: number
  steps: string[]
}
export interface BrainstormCard {
  kind: "brainstorm"
  score: number
  prompt: string
}
export type Card = RouteCard | ReposCard | SkillsCard | ContextCard | StepsCard | BrainstormCard

export const CARD_ORDER: CardKind[] = ["route", "repos", "skills", "context", "steps", "brainstorm"]
export const MAX_CARDS = 4

const BASE = { route: 6, repos: 4, skills: 4, keywords: 2, context: 3, steps: 3, brainstorm: 1 } as const
const MAX_REPOS = 4
const MAX_BLOCKS = 2
const MAX_CHIPS = 5

export interface TakeIssue {
  title: string
  labels: string[]
  body: string
  repo: string
  number: number
}

const uniq = (l: string[]) => {
  const seen = new Set<string>()
  return l.filter((x) => {
    const k = x.toLowerCase()
    if (!x || seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function takeCards({
  issue,
  plan,
  kun,
  toolkit,
  workflows,
  keywords,
  blocks = [],
  fallbackRoute,
}: {
  issue: TakeIssue
  plan: Plan | null
  /** The department's default route, for an issue whose formula kun could not plan. */
  fallbackRoute?: PlanRoute | null
  kun: KunLine
  toolkit: ToolkitItem[]
  workflows: Workflow[]
  keywords: string[]
  blocks?: { repo: string; block: string }[]
}): Card[] {
  // The hidden kun comments are bookkeeping, not what the issue says.
  const text = { title: issue.title, labels: issue.labels, body: issue.body.replace(/<!--[\s\S]*?-->/g, " ") }
  const weights = issueWeights(text)
  const fit = (s: string) => relevance(weights, s)
  /** A keyword or block name: its own words, plus the words that call it (nobody writes "responsive"). */
  const call = (w: string) => fit(w) + ALIAS_FACTOR * fit(ALIASES[w.toLowerCase()] ?? "")
  const scored = <C extends Card>(card: Omit<C, "score">, base: number, cardText: string): C =>
    ({ ...card, score: base + fit(cardText) / 2 }) as C

  const pool: Card[] = []

  // Route: the plan's, else the department's default.
  const route: PlanRoute | undefined = plan?.route ?? fallbackRoute ?? undefined
  if (route) {
    const meta = [route.lane, route.model, route.effort].filter(Boolean).join(" · ")
    pool.push(
      scored<RouteCard>(
        { kind: "route", label: route.label, meta, agent: route.agent, mode: route.mode },
        BASE.route,
        `${route.label.en} ${route.agent} ${route.lane}`,
      ),
    )
  }

  // Repositories: the issue's own, then kun's `repos=`, then the plan's.
  const repoNames = uniq([issue.repo, ...kun.repos, ...(plan?.repos ?? [])]).slice(0, MAX_REPOS)
  if (repoNames.length > 0) {
    const repos = repoNames.map((repo) => {
      const own = blocks
        .filter((b) => b.repo.toLowerCase() === repo.toLowerCase())
        .map((b, i) => ({ block: b.block, i, score: call(b.block) }))
      return { repo, blocks: top(own.map((o) => ({ item: o.block, score: o.score, i: o.i })), MAX_BLOCKS) }
    })
    pool.push(
      scored<ReposCard>({ kind: "repos", repos }, BASE.repos, repos.map((r) => `${r.repo} ${r.blocks.join(" ")}`).join(" ")),
    )
  }

  // Skills & agents: the plan's own, ranked; otherwise the keywords the issue's words call.
  const named = uniq([...(plan?.skills ?? []), ...(plan?.agents ?? []), ...(plan?.tools ?? [])])
  if (named.length > 0) {
    const ranked = named
      .map((w, i) => ({ w, i, s: fit(w) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, MAX_CHIPS)
      .map((x) => x.w)
    pool.push(scored<SkillsCard>({ kind: "skills", chips: ranked }, BASE.skills, ranked.join(" ")))
  } else {
    const chips = top(
      uniq(keywords).map((word, i) => ({
        item: word,
        i,
        score: call(word),
      })),
      MAX_CHIPS,
    )
    if (chips.length > 0) pool.push(scored<SkillsCard>({ kind: "skills", chips }, BASE.keywords, chips.join(" ")))
  }

  // Context: round 1's kit, without the bare repo row (the repositories card has it).
  const items = collectKit({
    issue: { title: issue.title, labels: issue.labels, body: issue.body, repo: issue.repo, number: issue.number },
    toolkit,
    workflows,
    keywords,
    blocks,
  })
    .filter((k) => k.kind !== "repo")
    .slice(0, 3)
  if (items.length > 0) {
    const best = Math.max(...items.map((k) => fit(`${k.title} ${k.why}`)))
    pool.push(scored<ContextCard>({ kind: "context", items }, BASE.context + best, items.map((k) => `${k.title} ${k.why}`).join(" ")))
  }

  // Steps: the plan's, else the issue's own checklist.
  const own = parseSteps(issue.body).map((s) => s.text)
  const steps = (plan && plan.steps.length > 0 ? plan.steps : own).slice(0, 3)
  if (steps.length > 0) pool.push(scored<StepsCard>({ kind: "steps", steps }, BASE.steps, steps.join(" ")))

  // Brainstorm: always a candidate, it only fills a slot.
  pool.push({ kind: "brainstorm", prompt: `Plan before doing: ${issuePrompt(issue)}`, score: BASE.brainstorm })

  return pool
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.score - a.c.score || a.i - b.i)
    .slice(0, MAX_CARDS)
    .map((x) => x.c)
    .sort((a, b) => CARD_ORDER.indexOf(a.kind) - CARD_ORDER.indexOf(b.kind))
}
