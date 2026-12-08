"use client"

// tasks — the Issues tab: the open GitHub issues of the selected department and repo, one row each (priority mark, title, who has it,
// Take, and a ⋯ menu for Open / Assign / Reply). Rows come from `gh` through the same `issues` command the banner reads; every write
// (take, assign, reply) runs on a click only, with a busy state and its error on the row.
import { MoreHorizontalIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import { useVisibleInterval } from "@/lib/use-visible-interval"
import { cn } from "@/lib/utils"

import { promptHref } from "../menu/config"
import { issuePrompt } from "../menu/issue-line"
import { getProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { ErrorLine, Muted, Pill } from "../support/parts"
import { openExternal } from "../web/actions"
import { assignIssue, getIssues, issueAssignees, replyIssue, takeIssue } from "./actions"
import { issuesCopy as copy } from "./config"
import { filterIssues, mergeIssues, priorityOf, sortIssues, type BannerIssue, type IssueFilter, type Person } from "./issues"

/** `gh` is asked at most this often (it is a GitHub call). */
const REFRESH_MS = 120_000
/** The rows shown before "Show all". */
const FIRST = 20

type Loaded = { lane: string; issues: BannerIssue[]; reason: string | null }
type Dialogs = { kind: "assign" | "reply"; issue: BannerIssue } | null

export function IssuesTab({ dept, repo, lang }: { dept: string; repo: string; lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const lane = `${dept}\n${repo}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [login, setLogin] = useState<string | null>(null)
  const [filter, setFilter] = useState<IssueFilter>("all")
  const [all, setAll] = useState(false)
  // Who is on an issue now, for the ones this visit changed (what `gh` answered).
  const [people, setPeople] = useState<Record<string, Person[]>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [dialog, setDialog] = useState<Dialogs>(null)
  const laneRef = useRef(lane)
  laneRef.current = lane

  const load = useCallback(async () => {
    const asked = `${dept}\n${repo}`
    const v = await getIssues(dept, repo ? [repo] : [])
    if (laneRef.current !== asked) return // another lane was picked meanwhile
    setLoaded({ lane: asked, issues: mergeIssues(v.issues, []).filter((i) => !repo || i.repo === repo), reason: v.reason })
  }, [dept, repo])

  useEffect(() => {
    setAll(false)
    setPeople({})
    setErrors({})
    if (inApp) void load()
  }, [inApp, load])
  useVisibleInterval(() => void load(), inApp ? REFRESH_MS : null)
  useEffect(() => {
    let live = true
    // The GitHub name learned from an earlier Take; else the kun login, which is often the same.
    const known = readGithub()
    if (known) setLogin(known)
    else void getProfile().then((p) => live && setLogin(p?.login ?? null))
    return () => {
      live = false
    }
  }, [])

  // Never another lane's rows while this one loads.
  const mine = loaded && loaded.lane === lane ? loaded : null
  const rows = useMemo(() => sortIssues((mine?.issues ?? []).map((i) => ({ ...i, assignees: people[i.key] ?? i.assignees }))), [mine, people])
  const counts = useMemo(
    () => ({ all: rows.length, mine: filterIssues(rows, "mine", login).length, free: filterIssues(rows, "free", login).length }),
    [rows, login],
  )
  const kinds = [counts.mine > 0, counts.free > 0, counts.all - counts.mine - counts.free > 0].filter(Boolean).length
  const shown = filterIssues(rows, kinds > 1 ? filter : "all", login)
  const visible = all ? shown : shown.slice(0, FIRST)

  const run = async (key: string, f: () => Promise<void>) => {
    setBusy(key)
    setErrors((e) => ({ ...e, [key]: "" }))
    try {
      await f()
    } catch (e) {
      setErrors((m) => ({ ...m, [key]: String(e instanceof Error ? e.message : e) }))
    } finally {
      setBusy(null)
    }
  }
  if (!inApp) return null
  if (!mine) return <Muted>{t(copy.loading)}</Muted>

  return (
    <div className="flex flex-col gap-2">
      {mine.reason ? <Muted>{reasonText(mine.reason, t)}</Muted> : null}
      {kinds > 1 ? (
        <div className="flex flex-wrap gap-2" role="group">
          {(["all", "mine", "free"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              aria-label={`${t(FILTER[f])} ${counts[f]}`}
              onClick={() => setFilter(f)}
              className={cn("rounded-full border px-3 py-1 text-sm", filter === f ? "border-foreground font-medium" : "text-muted-foreground border-border")}
            >
              {t(FILTER[f])} <span className="tabular-nums">{counts[f]}</span>
            </button>
          ))}
        </div>
      ) : null}
      {!mine.reason && rows.length === 0 ? <Muted>{t(copy.none)}</Muted> : null}
      {rows.length > 0 && shown.length === 0 ? <Muted>{t(copy.noneFilter)}</Muted> : null}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {visible.map((i) => (
          <li key={i.key} className="py-1.5">
            <Row
              issue={i}
              login={login}
              isAr={isAr}
              lang={lang}
              busy={busy === i.key}
              error={errors[i.key] || null}
              onTaken={(p) => {
                setPeople((m) => ({ ...m, [i.key]: p }))
                // Take is offered on a free issue only, so the one person on it now is the signed-in GitHub account.
                if (p.length === 1) {
                  setLogin(p[0].login)
                  writeGithub(p[0].login)
                }
              }}
              run={(f) => run(i.key, f)}
              onDialog={(kind) => setDialog({ kind, issue: i })}
            />
          </li>
        ))}
      </ul>
      {shown.length > visible.length ? (
        <button type="button" className="text-muted-foreground self-start text-sm underline-offset-2 hover:underline" onClick={() => setAll(true)}>
          {t(copy.showAll)} <span className="tabular-nums">{shown.length}</span>
        </button>
      ) : null}
      <AssignDialog dialog={dialog} t={t} onClose={() => setDialog(null)} onDone={(key, p) => setPeople((m) => ({ ...m, [key]: p }))} />
      <ReplyDialog dialog={dialog} t={t} onClose={() => setDialog(null)} />
    </div>
  )
}

const GITHUB_KEY = "kun.github.login"
const readGithub = (): string | null => {
  try {
    return localStorage.getItem(GITHUB_KEY)
  } catch {
    return null
  }
}
const writeGithub = (login: string) => {
  try {
    localStorage.setItem(GITHUB_KEY, login)
  } catch {}
}

const FILTER = { all: copy.filterAll, mine: copy.filterMine, free: copy.filterFree }

/** The line `gh` could not read, in words a person can act on. */
function reasonText(reason: string, t: (c: { en: string; ar: string }) => string): string {
  if (/not signed in|auth login/i.test(reason)) return t(copy.ghSignedOut)
  if (/not found|no such file|not installed|ENOENT/i.test(reason)) return t(copy.ghMissing)
  return t(copy.ghFailed)
}

function Row({ issue, login, isAr, lang, busy, error, onTaken, run, onDialog }: {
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
      ? router.push(promptHref(lang, issuePrompt(issue)))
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

function AssignDialog({ dialog, t, onClose, onDone }: { dialog: Dialogs; t: (c: { en: string; ar: string }) => string; onClose: () => void; onDone: (key: string, p: Person[]) => void }) {
  const open = dialog?.kind === "assign"
  const issue = dialog?.issue
  const [list, setList] = useState<Person[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !issue) return
    let live = true
    setList(null)
    setError(null)
    issueAssignees(issue.repo)
      .then((l) => live && setList(l))
      .catch((e) => live && (setList([]), setError(String(e instanceof Error ? e.message : e))))
    return () => {
      live = false
    }
  }, [open, issue])
  const pick = async (login: string) => {
    if (!issue) return
    setBusy(login)
    setError(null)
    try {
      onDone(issue.key, await assignIssue(issue.repo, issue.number, login))
      onClose()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{t(copy.assignTo)}</DialogTitle>
        {list === null ? <Muted>{t(copy.loading)}</Muted> : list.length === 0 && !error ? <Muted>{t(copy.noAssignees)}</Muted> : null}
        <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto">
          {(list ?? []).map((p) => (
            <Pill key={p.login} disabled={busy !== null} onClick={() => void pick(p.login)}>
              {p.login}
            </Pill>
          ))}
        </div>
        <ErrorLine error={error} />
      </DialogContent>
    </Dialog>
  )
}

function ReplyDialog({ dialog, t, onClose }: { dialog: Dialogs; t: (c: { en: string; ar: string }) => string; onClose: () => void }) {
  const open = dialog?.kind === "reply"
  const issue = dialog?.issue
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setText("")
      setError(null)
    }
  }, [open])
  const send = async () => {
    if (!issue || !text.trim()) return
    setBusy(true)
    setError(null)
    try {
      await replyIssue(issue.repo, issue.number, text.trim())
      onClose()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{t(copy.reply)}</DialogTitle>
        <Textarea dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t(copy.replyHint)} aria-label={t(copy.reply)} className="min-h-24" />
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <Pill onClick={onClose}>{t(copy.cancel)}</Pill>
          <Pill variant="default" disabled={busy || !text.trim()} onClick={() => void send()}>
            {t(copy.send)}
          </Pill>
        </div>
      </DialogContent>
    </Dialog>
  )
}
