// tasks — the TS face of mod.rs (IPC to the local Rust plugin). Null outside the machine app.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import type { IssuesView, Person } from "./issues"
import type { Found, IssuePage, PendingView, Readiness, SubmitEvent, TasksResponse } from "./types"

/** The server's queue and board, plus the local gate verdict for every task id. */
export type TasksView = TasksResponse & {
  readiness: Record<string, Readiness>
}

export async function getTasks(department: string): Promise<TasksView | null> {
  if (!isTauri()) return null
  return invoke<TasksView>("plugin:tasks|tasks", { department })
}

/** Re-checks the gate, claims the task and writes TASK.md. Open the chat with `?task=<id>` after. */
export async function startTask(id: string): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:tasks|start", { id })
}

export async function releaseTask(id: string): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:tasks|release", { id })
}

/** Sends the task to review with a summary; the CEO closes the issue. */
export async function finishTask(id: string, summary: string): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:tasks|done", { id, summary })
}

/**
 * Submits the work: uploads each file to the CDN through kun's presigned links (one progress event per
 * step), then posts the run receipt with the public links and their sha256 hashes. Resolves with the
 * links; rejects with kun's own reason when an upload or the receipt is refused.
 */
export async function submitWork(
  id: string,
  paths: string[],
  summary: string,
  next: string | null,
  onEvent: (event: SubmitEvent) => void,
): Promise<string[]> {
  if (!isTauri()) return []
  const channel = new Channel<SubmitEvent>()
  channel.onmessage = onEvent
  return invoke<string[]>("plugin:tasks|submit_work", { id, paths, summary, next, channel })
}

/** The open GitHub issues of the org, ranked for the department. Empty with a reason when `gh` is missing or signed out. */
export async function getIssues(department: string, repos: string[], sub = ""): Promise<IssuesView> {
  if (!isTauri()) return { issues: [], reason: null }
  try {
    return await invoke<IssuesView>("plugin:tasks|issues", { department, repos, sub: sub || null })
  } catch (e) {
    return { issues: [], reason: String(e) }
  }
}

/** The newest open issues kun's generators opened for a lane (department + repo; "" = all). */
export async function getGeneratedIssues(department: string, repo: string): Promise<IssuesView> {
  if (!isTauri()) return { issues: [], reason: null }
  try {
    return await invoke<IssuesView>("plugin:tasks|generated_issues", { department, repo })
  } catch (e) {
    return { issues: [], reason: String(e) }
  }
}

/** Assigns the issue to the signed-in GitHub account; resolves with who is on it now. */
export async function takeIssue(repo: string, number: number): Promise<Person[]> {
  if (!isTauri()) return []
  return invoke<Person[]>("plugin:tasks|take", { repo, number })
}

/** Who can be assigned on `databayt/<repo>`, sorted by login; empty outside the machine app. */
export async function issueAssignees(repo: string): Promise<Person[]> {
  if (!isTauri()) return []
  return invoke<Person[]>("plugin:tasks|assignees", { repo })
}

/** Assigns the issue to the given GitHub login; resolves with who is on it now. */
export async function assignIssue(repo: string, number: number, login: string): Promise<Person[]> {
  if (!isTauri()) return []
  return invoke<Person[]>("plugin:tasks|assign", { repo, number, login })
}

/** One issue as GitHub's page shows it; its HTML is already cleaned. Never kept: image links in it expire. */
export async function readIssue(repo: string, number: number): Promise<IssuePage> {
  if (!isTauri()) throw new Error("issues need the machine app")
  return invoke<IssuePage>("plugin:tasks|issue_page", { repo, number })
}

/** Comments on the issue. */
export async function replyIssue(repo: string, number: number, body: string): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:tasks|reply", { repo, number, body })
}

/** Receipts saved but not yet in kun's hands (offline, a timeout, a refusal); empty outside the machine app. */
export async function receiptsPending(): Promise<PendingView[]> {
  if (!isTauri()) return []
  try {
    return await invoke<PendingView[]>("plugin:tasks|receipts_pending")
  } catch {
    return []
  }
}

/** Grants or renews (true) or ends (false) the lease that keeps `receipts://live` flowing; no payload. */
export async function receiptsWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:tasks|receipts_watch", { on })
}

/** The same for one lane's issues: `tasks-issues/<department>/<repo>[/<sub>]://live` (see `liveKey`). */
export async function issuesWatch(on: boolean, department: string, repo: string, sub = ""): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:tasks|issues_watch", { on, department, repo, sub: sub || null })
}

/** Tries every pending receipt now; resolves with what is still pending. */
export async function receiptsRetry(): Promise<PendingView[]> {
  if (!isTauri()) return []
  return invoke<PendingView[]>("plugin:tasks|receipts_retry")
}

/** Forgets one pending receipt; resolves with what is still pending. */
export async function receiptsDiscard(receiptId: string): Promise<PendingView[]> {
  if (!isTauri()) return []
  return invoke<PendingView[]>("plugin:tasks|receipts_discard", { receiptId })
}

/** Issues of the org that mention `text`, created on or after `since` (YYYY-MM-DD): was the accepted plan's issue filed? */
export async function findIssueByText(text: string, since: string | null): Promise<Found[]> {
  if (!isTauri()) return []
  return invoke<Found[]>("plugin:tasks|find_issue_by_text", { text, since })
}
