// plan-pure — the execution plan of ONE issue, as a view model. Pure: no React, no IPC
// (node --test src/components/menu/plan-pure.test.ts). It joins what the issue says itself (its own
// "## Steps" checklist, its labels) with kun's plan for the formula the issue was filled from
// (`station.mjs plan`, read raw by stationPlan). It never carries where a run executes: no lane,
// no model, no permission mode — those are not for the screen.
import type { Task } from "../tasks/types.ts"

export interface Step {
  text: string
  /** true / false for the issue's own checklist; null when the step is only a plan line. */
  done: boolean | null
}

type Pair = { en: string; ar: string }

/** The station plan as the menu reads it: every field optional upstream, every field defaulted here. */
export interface Plan {
  id: string
  label: Pair
  data: "private" | "own" | ""
  record: string
  gate: string
  steps: string[]
  stepsFrom: "steps" | "deliverable"
  stages: { n: number; key: string; label: Pair; tool: string }[]
  agents: string[]
  skills: string[]
  tools: string[]
  keywords: { en: string[]; ar: string[] }
  workflow: string | null
  items: string[]
  repos: string[]
  /** Where kun would run it: lane, model and effort are optional (an older kun names neither). */
  route?: PlanRoute
}

export interface PlanRoute {
  id: string
  mode: string
  lane: string
  agent: string
  model: string
  effort: string
  label: Pair
}

export type ConfigKey = "data" | "repos" | "due" | "points" | "record" | "gate"

export interface IssuePlan {
  steps: Step[]
  stepsFrom: "issue" | "steps" | "stages" | "deliverable" | "long" | null
  tools: string[]
  skills: string[]
  agents: string[]
  keywords: string[]
  workflow: string | null
  plugins: string[]
  /** Rows the screen labels itself (the label is the key's copy); `data` carries the class, "private". */
  config: { key: ConfigKey; value: string }[]
  /** Nothing at all to show. */
  empty: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "")
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const pair = (v: unknown): Pair => {
  if (typeof v === "string") return { en: v.trim(), ar: v.trim() }
  const o = isObj(v) ? v : {}
  const en = str(o.en)
  const ar = str(o.ar)
  return { en: en || ar, ar: ar || en }
}

/**
 * The task-list lines (`- [ ]`, `- [x]`, `* [ ]`, `1. [ ]`) under a heading of this name (any level,
 * any case) up to the next heading. No such heading: none.
 */
export function parseChecklist(body: string | null | undefined, heading: string): Step[] {
  const out: Step[] = []
  let inside = false
  for (const line of (body ?? "").split(/\r?\n/)) {
    const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)
    if (h) {
      inside = h[1].replace(/:\s*$/, "").trim().toLowerCase() === heading
      continue
    }
    if (!inside) continue
    const m = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*\S)\s*$/.exec(line)
    if (m) out.push({ text: m[2].trim(), done: m[1] !== " " })
  }
  return out
}

/** The issue's own "## Steps". */
export const parseSteps = (body: string | null | undefined): Step[] => parseChecklist(body, "steps")

/** A tolerant reader of `station.mjs plan --json`: null on `{error}` or anything that is not a plan. */
export function parsePlan(raw: unknown): Plan | null {
  if (!isObj(raw) || raw.error !== undefined || typeof raw.id !== "string" || !raw.id) return null
  const kw = isObj(raw.keywords) ? raw.keywords : {}
  const data = raw.data === "private" || raw.data === "own" ? raw.data : ""
  const steps = Array.isArray(raw.steps) ? raw.steps.map((s) => (isObj(s) ? str(s.text) : str(s))).filter(Boolean) : []
  const stages = Array.isArray(raw.stages)
    ? raw.stages.filter(isObj).map((s, i) => ({
        n: typeof s.n === "number" ? s.n : i + 1,
        key: str(s.key),
        label: pair(s.label),
        tool: str(s.tool),
      }))
    : []
  return {
    id: raw.id,
    label: pair(raw.label),
    data,
    record: str(raw.record),
    gate: str(raw.gate),
    steps,
    stepsFrom: raw.steps_from === "steps" ? "steps" : "deliverable",
    stages,
    agents: strs(raw.agents),
    skills: strs(raw.skills),
    tools: strs(raw.tools),
    keywords: { en: strs(kw.en), ar: strs(kw.ar) },
    workflow: str(raw.workflow) || null,
    items: strs(raw.items),
    repos: strs(raw.repos),
    route: parseRoute(raw.route),
  }
}

function parseRoute(v: unknown): PlanRoute | undefined {
  if (!isObj(v)) return undefined
  const route = {
    id: str(v.id),
    mode: str(v.mode),
    lane: str(v.lane),
    agent: str(v.agent),
    model: str(v.model),
    effort: str(v.effort),
    label: pair(v.label),
  }
  return route.id || route.lane || route.label.en ? route : undefined
}

const uniq = (l: string[]) => [...new Set(l)]

/** What to draw for one issue: its steps, tools, words and settings. */
export function issuePlan(task: Task, plan: Plan | null, isAr: boolean): IssuePlan {
  const lang = isAr ? "ar" : "en"
  const own = parseSteps(task.body)
  let steps: Step[] = []
  let stepsFrom: IssuePlan["stepsFrom"] = null
  if (own.length > 0) {
    steps = own
    stepsFrom = "issue"
  } else if (plan && plan.stepsFrom === "steps" && plan.steps.length > 0) {
    steps = plan.steps.map((text) => ({ text, done: null }))
    stepsFrom = "steps"
  } else if (plan && plan.stages.length >= 2) {
    steps = plan.stages.map((s) => {
      const name = s.label[lang] || s.key
      return { text: `${s.n}. ${name}${s.tool ? ` · ${s.tool}` : ""}`, done: null }
    })
    stepsFrom = "stages"
  } else if (plan && plan.steps.length > 0) {
    steps = plan.steps.map((text) => ({ text, done: null }))
    stepsFrom = "deliverable"
  }

  const other = isAr ? plan?.keywords.en : plan?.keywords.ar
  const keywords = uniq((plan?.keywords[lang].length ? plan.keywords[lang] : other) ?? [])
  const plugins = uniq((plan?.items ?? []).filter((i) => i.startsWith("plugin:")).map((i) => i.slice(7)).filter(Boolean))

  const config: IssuePlan["config"] = []
  if (task.private || plan?.data === "private") config.push({ key: "data", value: "private" })
  if (task.kun.repos.length > 0) config.push({ key: "repos", value: task.kun.repos.join(", ") })
  if (task.kun.due) config.push({ key: "due", value: task.kun.due })
  if (task.points != null) config.push({ key: "points", value: String(task.points) })
  if (plan?.record && plan.record !== "none") config.push({ key: "record", value: plan.record })
  if (plan?.gate) config.push({ key: "gate", value: plan.gate })

  const out: IssuePlan = {
    steps,
    stepsFrom,
    tools: uniq(plan?.tools ?? []),
    skills: uniq(plan?.skills ?? []),
    agents: uniq(plan?.agents ?? []),
    keywords,
    workflow: plan?.workflow ?? null,
    plugins,
    config,
    empty: false,
  }
  out.empty =
    steps.length === 0 &&
    !out.tools.length &&
    !out.skills.length &&
    !out.agents.length &&
    !keywords.length &&
    !out.workflow &&
    !plugins.length &&
    config.length === 0
  return out
}

/**
 * The plan with a long run's steps in place of its own: the run's checklist is the one that ticks. A run with no
 * steps yet (its plan is not written) changes nothing, so the card never goes blank while it starts.
 */
export function withRunSteps(plan: IssuePlan, run: { steps: { text: string; done: boolean }[] } | null | undefined): IssuePlan {
  if (!run || run.steps.length === 0) return plan
  return { ...plan, steps: run.steps.map((s) => ({ text: s.text, done: s.done })), stepsFrom: "long", empty: false }
}

/** "3 pts" / "3 نقاط" — the short form for an issue card. */
export function pointsShort(n: number, isAr: boolean): string {
  if (!isAr) return `${n} ${n === 1 ? "pt" : "pts"}`
  return n === 1 ? "نقطة" : n === 2 ? "نقطتان" : n >= 3 && n <= 10 ? `${n} نقاط` : `${n} نقطة`
}

/** A due date for a card: "Dec 10" / "10 ديسمبر"; what does not parse is shown as written. */
export function dueShort(due: string, isAr: boolean): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(due)
  const d = new Date(dateOnly ? `${due}T00:00:00Z` : due)
  if (Number.isNaN(d.getTime())) return due
  return new Intl.DateTimeFormat(isAr ? "ar-u-nu-latn" : "en", { month: "short", day: "numeric", ...(dateOnly ? { timeZone: "UTC" } : {}) }).format(d)
}
