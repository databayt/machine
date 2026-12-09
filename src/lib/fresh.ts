// Fresh events — the Rust side answers some reads with the last-known value at once, then emits the
// fresh one as a global Tauri event. These helpers subscribe to it; outside the app they do nothing.
import { isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"

import { forget } from "@/lib/once"
import type { TeamResponse } from "@/components/network/types"
import type { IssuesView } from "@/components/tasks/issues"
import type { RepoRow } from "@/components/repos/types"
import type { TasksView } from "@/components/tasks/actions"
import type { UpdateInfo } from "@/components/health/types"
import type { VoiceStatus } from "@/components/voice/types"

/** Calls `cb` with each payload of the global `event`. Returns the unsubscribe; a no-op outside the Tauri app. */
export function onFresh<T>(event: string, cb: (payload: T) => void): () => void {
  if (!isTauri()) return () => {}
  let off: (() => void) | null = null
  let done = false
  listen<T>(event, (e) => cb(e.payload)).then(
    (un) => {
      if (done) un()
      else off = un
    },
    () => {},
  )
  return () => {
    done = true
    off?.()
    off = null
  }
}

/** The task queue and board of `department`, fresh. Other departments' events are ignored. */
export function onTasksFresh(department: string, cb: (view: TasksView) => void): () => void {
  return onFresh<{ department: string; view: TasksView }>("tasks://fresh", (p) => {
    if (p.department === department) cb(p.view)
  })
}

/** The generated issues of one lane (department + repo), fresh. Other lanes' events are ignored. */
export function onIssuesFresh(department: string, repo: string, cb: (view: IssuesView) => void): () => void {
  return onFresh<{ department: string; repo: string; view: IssuesView }>("issues://fresh", (p) => {
    if (p.department === department && p.repo === repo) cb(p.view)
  })
}

/** The repo list fresh, only when it answers the same request: `org` = an org list was passed, `fetch` = GitHub was asked first. */
export function onReposFresh(match: { org?: boolean; fetch?: boolean }, cb: (rows: RepoRow[]) => void): () => void {
  return onFresh<{ org: boolean; fetch: boolean; rows: RepoRow[] }>("repos://fresh", (p) => {
    if (p.org === (match.org ?? false) && p.fetch === (match.fetch ?? false)) cb(p.rows)
  })
}

export function onVoiceFresh(cb: (status: VoiceStatus) => void): () => void {
  return onFresh<VoiceStatus>("voice://fresh", cb)
}

/** The update check fresh (null = current). Drops the shared read so a later mount does not re-show the stale answer. */
export function onUpdateFresh(cb: (info: UpdateInfo | null) => void): () => void {
  return onFresh<UpdateInfo | null>("update://fresh", (info) => {
    forget("update_check")
    cb(info)
  })
}

/** The whole team roster fresh (a changed answer behind a cached one). */
export function onTeamFresh(cb: (team: TeamResponse) => void): () => void {
  return onFresh<TeamResponse>("team://fresh", cb)
}
