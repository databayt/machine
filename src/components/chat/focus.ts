// chat — the person's focus: the department tab's sub-department, the repo's block and the open issue.
// It re-ranks the home options (the station's board) and rides along into prompt refine.
// Pure: no React, no IPC (node --test src/components/chat/focus.test.ts).
import type { BoardSprint, SprintTask, StationFocus } from "../pack/types.ts"
import type { RefineFocus } from "./types.ts"

/** What the person is focused on. Every part may be empty; an empty focus changes nothing anywhere. */
export interface Focus {
  /** The sub-department ("" = the whole department). */
  sub: string
  /** The block ("" = the whole repo) and its folder in the repo, when kun's index knows it. */
  block: string
  blockPath: string
  /** The open issue (`databayt/<repo>#<n>`), its title and labels when they are known. */
  issue: string | null
  issueTitle: string | null
  issueLabels: string | null
  /** The department's sprint, for refine's one-line context. */
  sprintNumber: number | null
  sprintGoal: string | null
}

/** The issue the person is on: its reference and, when the sprint knows it, its title. */
export interface FocusIssue {
  ref: string
  title: string | null
}

const ISSUE_REF = /^databayt\/[A-Za-z0-9._-]+#\d{1,9}$/
/** Sprint states that mean the work is over. */
const OVER = new Set(["done", "closed"])

/** A valid `databayt/<repo>#<n>`, else null. */
export function issueRefOf(s: string | null | undefined): string | null {
  const t = (s ?? "").trim()
  return ISSUE_REF.test(t) ? t : null
}

/** A task's title; null for a private one, because the title goes into refine's prompt and that can run on a free route. */
const openTitle = (t: SprintTask): string | null => (t.private === false ? t.title.trim() || null : null)

/**
 * The issue in focus: the started task first, else the person's own open task of this department's sprint, else none.
 * `sprint` is the one the board last printed for this department; a task whose formula belongs to another department is not this one's.
 */
export function focusIssue(i: {
  task: string | null | undefined
  sprint: BoardSprint | null | undefined
  login: string | null | undefined
  dept: string
}): FocusIssue | null {
  const tasks = i.sprint?.tasks ?? []
  const started = issueRefOf(i.task)
  if (started) {
    const known = tasks.find((t) => t.issue === started)
    return { ref: started, title: known ? openTitle(known) : null }
  }
  const login = (i.login ?? "").trim().toLowerCase()
  if (!login) return null
  const own = tasks.find(
    (t) =>
      (t.owner ?? "").trim().toLowerCase() === login &&
      issueRefOf(t.issue) !== null &&
      !OVER.has((t.state ?? "").trim().toLowerCase()) &&
      (!t.formula || t.formula.startsWith(`${i.dept}.`)),
  )
  const ref = issueRefOf(own?.issue)
  return ref && own ? { ref, title: openTitle(own) } : null
}

/** The focus as one value: when it is equal, nothing needs asking again. */
export function focusKey(f: Pick<Focus, "sub" | "block" | "issue">): string {
  return `${f.sub}|${f.block}|${f.issue ?? ""}`
}

/** The focus as the station takes it: empty parts are null so no flag is sent. */
export function stationFocus(f: Focus): StationFocus {
  const some = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)
  return { sub: some(f.sub), block: some(f.block), issue: f.issue, issueTitle: some(f.issueTitle), issueLabels: some(f.issueLabels) }
}

/** The focus as refine takes it; null when there is nothing to say, so the prompt stays as it was. */
export function refineFocus(f: Focus): RefineFocus | null {
  const some = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)
  const out: RefineFocus = {
    sub: some(f.sub),
    block: some(f.block),
    blockPath: f.block ? some(f.blockPath) : null,
    issueRef: f.issue,
    issueTitle: f.issue ? some(f.issueTitle) : null,
    sprintNumber: f.sprintNumber && f.sprintNumber > 0 ? f.sprintNumber : null,
    sprintGoal: some(f.sprintGoal),
  }
  return Object.values(out).some((v) => v !== null) ? out : null
}
