"use client"

// tasks — one issue of the Issues view: its title, who has it, and the hands that take, assign or reply.
import { MoreHorizontalIcon } from "lucide-react"
import { useRouter } from "next/navigation"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import { handOffHome } from "../chat/handoff"
import { issuePrompt } from "../menu/issue-line"
import { ErrorLine, Pill } from "../support/parts"
import { openExternal } from "../brainstorm/actions"
import { takeIssue } from "./actions"
import { issuesCopy as copy } from "./config"
import { priorityOf, type BannerIssue, type Person } from "./issues"

/** The line `gh` could not read, in words a person can act on. */
export function reasonText(reason: string, t: (c: { en: string; ar: string }) => string): string {
  if (/not signed in|auth login/i.test(reason)) return t(copy.ghSignedOut)
  if (/not found|no such file|not installed|ENOENT/i.test(reason)) return t(copy.ghMissing)
  return t(copy.ghFailed)
}

export function IssueRow({ issue, login, isAr, lang, busy, error, onTaken, run, onDialog }: {
  issue: BannerIssue
  login: string | null
  isAr: boolean
  lang: Locale
  busy: boolean
  error: string | null
  onTaken: (people: Person[]) => void
  run: (f: () => Promise<void>) => Promise<void>
  onDialog: (kind: "assign" | "reply") => void
}) {
  const t = tr(isAr)
  const router = useRouter()
  const p = priorityOf(issue.labels)
  const onMe = !!login && issue.assignees.some((a) => a.login.toLowerCase() === login.toLowerCase())
  const who = issue.assignees.length === 0 ? t(copy.free) : onMe ? t(copy.you) : issue.assignees.map((a) => a.login).join(", ")
  const ago = updatedText(issue.updatedAt, isAr)
  const sub = [`#${issue.number}`, ago ? `${t(copy.updated)} ${ago}` : "", who].filter(Boolean).join(" · ")
  const act = () =>
    onMe
      ? handOffHome(router, lang, issuePrompt(issue))
      : void run(async () => onTaken(await takeIssue(issue.repo, issue.number)))
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className={cn("w-6 shrink-0 text-xs tabular-nums", p === 0 ? "text-destructive font-medium" : "text-muted-foreground")} dir="ltr">
          {p === null ? "" : `P${p}`}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm" title={issue.title}>
            <bdi>{issue.title}</bdi>
          </p>
          <p className="text-muted-foreground truncate text-xs">
            <bdi>{sub}</bdi>
          </p>
        </div>
        {/* An issue somebody else holds is not offered: handing it over is Assign, in the menu. */}
        {onMe || issue.assignees.length === 0 ? (
          <Pill disabled={busy} onClick={act}>
            {t(onMe ? copy.continueIssue : copy.take)}
          </Pill>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label={t(copy.more)} className="text-muted-foreground hover:bg-muted inline-flex size-8 shrink-0 items-center justify-center rounded-full">
              <MoreHorizontalIcon className="size-4" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[120]">
            <DropdownMenuItem onSelect={() => void openExternal(issue.url)}>{t(copy.openGithub)}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDialog("assign")}>{t(copy.assign)}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDialog("reply")}>{t(copy.reply)}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="ps-8">
        <ErrorLine error={error} />
      </div>
    </div>
  )
}

/** "2 d ago": the page's language, short; empty for a time that does not parse. */
function updatedText(iso: string, isAr: boolean): string {
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return ""
  const diff = at - Date.now()
  const fmt = new Intl.RelativeTimeFormat(isAr ? "ar" : "en", { numeric: "auto", style: "short" })
  for (const [unit, ms] of [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000]] as const) if (Math.abs(diff) >= ms) return fmt.format(Math.round(diff / ms), unit)
  return fmt.format(0, "minute")
}
