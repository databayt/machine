// tasks — the GitHub issues the menu's banner cycles through: the shapes `plugin:tasks|issues` returns,
// and the merge with kun's own tasks. Pure, so it is tested (issues.test.ts).
import { parseToolkit, type ToolkitItem } from "../menu/toolkit.ts"
import type { PageLabel, Task } from "./types.ts"

export interface Person {
  login: string
  avatar: string
}

/** One open issue, as `gh` sees it (the Rust side's `Issue`). */
export interface GhIssue {
  repo: string
  number: number
  title: string
  url: string
  labels: string[]
  /** The same labels with their GitHub colours; missing in an older snapshot and on kun's own tasks. */
  labelColors?: PageLabel[]
  assignees: Person[]
  updatedAt: string
  body: string
  /** Who opened it; null for kun's own tasks, which carry no author. */
  author: Person | null
  createdAt: string
  /** GitHub's authorAssociation (OWNER, MEMBER, CONTRIBUTOR, NONE …); "" when unknown. */
  authorAssociation: string
}

/** What `plugin:tasks|issues` answers: the list, and why it is empty when `gh` could not say. */
export interface IssuesView {
  issues: GhIssue[]
  reason: string | null
}

/** An issue on the banner: `gh`'s, kun's, or both (`taskId` is kun's id when kun has it). */
export interface BannerIssue extends GhIssue {
  key: string
  taskId: string | null
  /** The resolved toolkit kun hid in the body (`<!-- kun-toolkit: … -->`); [] when it has none. */
  toolkit: ToolkitItem[]
}

export const issueKey = (repo: string, number: number) => `${repo}#${number}`

const avatarOf = (login: string): Person => ({ login, avatar: `https://github.com/${encodeURIComponent(login)}.png?size=64` })

/** A kun task as a banner issue; its labels are the little kun knows (priority, points). */
export function fromTask(t: Task): BannerIssue {
  const logins = [...new Set([t.holder, t.assignee].filter((x): x is string => !!x))]
  return {
    key: issueKey(t.repo, t.number),
    taskId: t.id,
    toolkit: parseToolkit(t.body),
    repo: t.repo,
    number: t.number,
    title: t.title,
    url: t.url,
    labels: [t.department, t.priority != null ? `P${t.priority}` : ""].filter(Boolean),
    assignees: logins.map(avatarOf),
    updatedAt: t.updatedAt,
    body: t.body,
    author: null,
    createdAt: t.createdAt || t.updatedAt,
    authorAssociation: "",
  }
}

/**
 * `gh`'s issues first, in the order the Rust side ranked them, then the kun tasks `gh` did not list.
 * One entry per repo#number: where both know it, `gh`'s labels and avatars win and kun's task id is kept.
 */
export function mergeIssues(gh: GhIssue[], tasks: Task[]): BannerIssue[] {
  const byKey = new Map(tasks.map((t) => [issueKey(t.repo, t.number), t]))
  const out: BannerIssue[] = []
  const seen = new Set<string>()
  for (const g of gh) {
    const key = issueKey(g.repo, g.number)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...g, key, taskId: byKey.get(key)?.id ?? null, toolkit: parseToolkit(g.body) })
  }
  for (const t of tasks) {
    const key = issueKey(t.repo, t.number)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(fromTask(t))
  }
  return out
}

/** An issue's labels ready to draw; one whose colour is unknown wears GitHub's grey. */
export function paintedLabels(issue: Pick<GhIssue, "labels" | "labelColors">): PageLabel[] {
  const known = new Map((issue.labelColors ?? []).map((l) => [l.name, l]))
  return issue.labels.map((name) => known.get(name) ?? { name, color: "#ededed", light: true })
}

/** The priority a label set names, 0 (P0) to 3 (P3): `P1`, `P0-critical`, `priority/p2`, `priority:p3`. Null when none; the most urgent wins. */
export function priorityOf(labels: readonly string[]): number | null {
  let best: number | null = null
  for (const l of labels) {
    const m = /^(?:priority[/: -]?)?p([0-3])(?:$|[^a-z0-9])/i.exec(l.trim())
    if (m && (best === null || Number(m[1]) < best)) best = Number(m[1])
  }
  return best
}

type Sortable = { key: string; labels: string[]; updatedAt: string }

/** Priority first (P0 on top, none last), then the newest update, then the key; a new array. */
export function sortIssues<T extends Sortable>(list: readonly T[]): T[] {
  const time = (s: string) => {
    const t = Date.parse(s)
    return Number.isNaN(t) ? 0 : t
  }
  return [...list].sort((a, b) => {
    const pa = priorityOf(a.labels) ?? 99
    const pb = priorityOf(b.labels) ?? 99
    return pa - pb || time(b.updatedAt) - time(a.updatedAt) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  })
}

export type IssueFilter = "all" | "mine" | "free"

/** All; the issues on `login` (case-insensitive; none when it is unknown); or the ones nobody holds. */
export function filterIssues<T extends { assignees: Person[] }>(list: readonly T[], filter: IssueFilter, login: string | null | undefined): T[] {
  if (filter === "free") return list.filter((i) => i.assignees.length === 0)
  if (filter === "mine") {
    const me = (login ?? "").toLowerCase()
    return me ? list.filter((i) => i.assignees.some((p) => p.login.toLowerCase() === me)) : []
  }
  return [...list]
}
