// tasks — the pure half of the issue page: which link is an issue of the org, and GitHub's words for a time, a
// role and a state. English only, as GitHub's page is (node --test src/components/tasks/issue-page-pure.test.ts).

export interface IssueAt {
  repo: string
  number: number
}

/** The databayt issue a GitHub address names, with or without a comment anchor; null for any other page. */
export function issueAt(url: string | null | undefined): IssueAt | null {
  const m = /^https:\/\/github\.com\/databayt\/([\w.-]+)\/issues\/(\d+)(?:[?#].*)?$/.exec(url ?? "")
  return m && Number(m[2]) > 0 ? { repo: m[1], number: Number(m[2]) } : null
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "now", "5m ago", "3h ago", "2d ago", "2w ago"; past a month the day itself, with the year when it is another one. */
export function ago(iso: string, nowMs: number): string {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ""
  const s = Math.max(0, Math.floor((nowMs - at) / 1000))
  // GitHub rounds to the nearest unit: 13 days are "2w ago".
  const [m, h, days] = [Math.round(s / 60), Math.round(s / 3600), Math.round(s / 86400)]
  if (s < 60) return "now"
  if (m < 60) return `${m}m ago`
  if (h < 24) return `${h}h ago`
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.round(days / 7)}w ago`
  const d = new Date(at)
  const day = `on ${MONTHS[d.getMonth()]} ${d.getDate()}`
  return d.getFullYear() === new Date(nowMs).getFullYear() ? day : `${day}, ${d.getFullYear()}`
}

const ROLES: Record<string, string> = { OWNER: "Owner", MEMBER: "Member", COLLABORATOR: "Collaborator", CONTRIBUTOR: "Contributor" }

/** The small badge beside a name; null for a person with no tie to the repository. */
export const role = (association: string): string | null => ROLES[association] ?? null

export type State = "open" | "done" | "dropped"

/** Open is green, completed purple, not planned and duplicate grey. */
export function stateOf(open: boolean, reason: string): { state: State; word: string } {
  if (open) return { state: "open", word: "Open" }
  if (reason === "NOT_PLANNED") return { state: "dropped", word: "Not planned" }
  if (reason === "DUPLICATE") return { state: "dropped", word: "Duplicate" }
  return { state: "done", word: "Closed" }
}

/** "closed this as completed", and so on; a reason GitHub did not give is left out. */
export const closedAs = (reason: string): string =>
  reason ? `closed this as ${reason.toLowerCase().replace(/_/g, " ")}` : "closed this"
