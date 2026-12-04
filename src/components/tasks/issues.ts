// tasks — the GitHub issues the menu's banner cycles through: the shapes `plugin:tasks|issues` returns,
// and the merge with kun's own tasks. Pure, so it is tested (issues.test.ts).
import { parseToolkit, type ToolkitItem } from "../menu/toolkit.ts"
import type { Task } from "./types.ts"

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
    createdAt: t.updatedAt,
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
