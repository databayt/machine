// menu — the GitHub issue behind a banner card: the issue itself, or the one a spotlight item's task names.
import { issueKey, type BannerIssue, type Person } from "../tasks/issues";

/** What the issue actions need: the banner's issue, or the one behind a spotlight item's task. */
export type IssueRef = Pick<BannerIssue, "key" | "repo" | "number" | "url" | "taskId" | "title"> & { assignees?: Person[] };

/** `databayt/<repo>#<number>` → the issue it names (null for anything else). */
export function refOf(taskId: string | undefined, title = ""): IssueRef | null {
  const m = taskId ? /^databayt\/([\w.-]+)#(\d+)$/.exec(taskId) : null;
  if (!m) return null;
  const number = Number(m[2]);
  return { key: issueKey(m[1], number), repo: m[1], number, url: `https://github.com/databayt/${m[1]}/issues/${number}`, taskId: taskId!, title };
}
