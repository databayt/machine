"use client"

// sessions — a group's header (the day, `repo › block` with the repo icon, or `department › sub` with its icon)
// and the Resume all control beside it.
import { cn } from "@/lib/utils"

import { deptIcon } from "../chat/department-select"
import { RepoIcon } from "../chat/repo-logo"
import { isSeatRow } from "../chat/seat-thread-pure"
import { COPY, pill, quiet, type Copy } from "./config"
import type { Group, View } from "./resume-pure"
import type { Session } from "./types"

interface GroupTitleProps {
  g: Group
  view: View
  t: (k: Copy) => string
  deptTitle: (name: string) => string
  subTitle: (dept: string, sub: string) => string
}

export function GroupTitle({ g, view, t, deptTitle, subTitle }: GroupTitleProps) {
  if (g.day) return t(COPY.groups[g.day])
  if (view === "department") {
    const Icon = deptIcon(g.department ?? "")
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon className="size-4" aria-hidden />
        {deptTitle(g.department ?? "")}
        {g.sub && <> › {subTitle(g.department ?? "", g.sub)}</>}
      </span>
    )
  }
  if (!g.repo) return t(COPY.noRepo)
  return (
    <span className="inline-flex items-center gap-1.5">
      <RepoIcon className="size-4" />
      <bdi dir="ltr">{g.repo}{g.block && <> › {g.block}</>}</bdi>
    </span>
  )
}

interface GroupActionProps {
  group: string
  rows: Session[]
  t: (k: Copy) => string
  runGroup: string | null
  askAll: string | null
  setAskAll: (group: string | null) => void
  stopAll: () => void
  resumeAll: (group: string, rows: Session[]) => Promise<void>
}

export function GroupAction({ group, rows: all, t, runGroup, askAll, setAskAll, stopAll, resumeAll }: GroupActionProps) {
  // Resume all runs chats; a seat conversation is not one.
  const rows = all.filter((r) => !isSeatRow(r.id))
  if (rows.length === 0) return null
  const busy = runGroup !== null
  if (runGroup === group)
    return (
      <button type="button" onClick={stopAll} className={quiet}>{t(COPY.stopAll)}</button>
    )
  if (askAll === group)
    return (
      <span className="flex items-center gap-2">
        <span className="text-sm">{t(COPY.resumeAsk).replace("{n}", String(rows.length))}</span>
        <button type="button" onClick={() => void resumeAll(group, rows)} className={cn(pill, "bg-foreground text-background")}>{t(COPY.resume)}</button>
        <button type="button" onClick={() => setAskAll(null)} className={cn(pill, "bg-muted")}>{t(COPY.cancel)}</button>
      </span>
    )
  return (
    <button type="button" disabled={busy} onClick={() => setAskAll(group)} className={cn(quiet, "disabled:opacity-40")}>{t(COPY.resumeAll)}</button>
  )
}
