"use client"

// chat — what the "@session" and "#" menus read while they are open: the other sessions (one read, kept ten seconds) and the open
// issues of the chat's repo (kept thirty seconds). Late answers are dropped; nothing is read while a menu is closed.
import { useEffect, useState } from "react"

import { shared } from "@/lib/once"
import { getIssues } from "../tasks/actions"
import type { Peer } from "./session-mention-pure"
import type { IssueLike } from "./issue-mention-pure"
import { peersList } from "./peers-read"

/** The repo name the issues are read for: `databayt/hogwarts` and `hogwarts` both give `hogwarts`. */
export const repoName = (repo: string | null | undefined): string | null => {
  const r = (repo ?? "").trim()
  return r ? r.slice(r.lastIndexOf("/") + 1) || null : null
}

/** The sessions, read when `open` turns on; null until answered, and for good when the command is missing. */
export function useSessions(open: boolean): Peer[] | null {
  const [peers, setPeers] = useState<Peer[] | null>(null)
  useEffect(() => {
    if (!open) return
    let live = true
    void shared("chat:peers", 10_000, () => peersList()).then((l) => live && setPeers(l))
    return () => {
      live = false
    }
  }, [open])
  return open ? peers : null
}

export interface IssuesRead {
  issues: IssueLike[] | null
  /** Why they could not be read (gh missing or signed out); null otherwise. */
  reason: string | null
}

/** The open issues of `repo`, read when `open` turns on; never for a chat with no repo. */
export function useIssues(open: boolean, repo: string | null): IssuesRead {
  const [read, setRead] = useState<{ repo: string; value: IssuesRead } | null>(null)
  const name = repoName(repo)
  useEffect(() => {
    if (!open || !name) return
    let live = true
    void shared(`chat:issues:${name}`, 30_000, () => getIssues("", [name])).then((v) => live && setRead({ repo: name, value: { issues: v.issues, reason: v.reason } }))
    return () => {
      live = false
    }
  }, [open, name])
  return open && name && read?.repo === name ? read.value : { issues: null, reason: null }
}
