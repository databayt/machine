"use client"

// The middle pane: one folder (or the same role of every connected mailbox merged) as conversations.
// Header: the folder's name and "N messages, M unread"; under it the department and repo filters (the
// home composer's pills; kept in localStorage for this page only, never in Settings). A row has the blue
// unread dot in the gutter, the sender, the mailbox and time at the end, the subject and two lines of
// snippet; the open one is filled blue, as in Apple Mail. In the Inbox a flat "Needs you" group of up to
// five conversations sits above the rest, each with chips saying why. While a filter is on the list
// reads pages 0-3 of every source at once and Older/Newer step aside; otherwise they page under.
// The search words come from the toolbar (`query`).
import { CheckIcon, ChevronDownIcon, LayoutGridIcon, ListFilter, PanelLeft, Paperclip, SquarePen } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { DepartmentSelect, type DepartmentOption, row as menuRow, trigger } from "../chat/department-select"
import { RepoLogo } from "../chat/repo-logo"
import { repoLabel } from "../chat/repos"
import type { RepoEntry } from "../chat/types"
import { copy as menuCopy } from "../menu/config"
import { mailList } from "./actions"
import { copy, MAILBOXES } from "./config"
import { classifyThread, type Class, type Ctx, type Focus, needsYou } from "./context"
import { errorText, mergePages, rowKey, type MailRow, threadsAcross, type Thread, whenShort, who } from "./pure"
import { SearchField, type SearchProps } from "./toolbar"
import type { MailPage } from "./types"

export interface Source {
  address: string
  folder: string
}

/** What the page knows about its mail: the classifier's context, the repo menu and the departments. */
export interface MailContext {
  ctx: Ctx
  repos: readonly RepoEntry[]
  depts: readonly DepartmentOption[]
}

/** How many pages of each source a filtered list reads at once. */
const FILTER_PAGES = [0, 1, 2, 3]

const DEPT_KEY = "kun.mail.dept"
const REPO_KEY = "kun.mail.repo"
const remembered = (key: string): string => {
  try {
    return localStorage.getItem(key) || "all"
  } catch {
    return "all"
  }
}
const remember = (key: string, value: string) => {
  try {
    if (value !== "all") localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    // private mode: the pick lasts until the page closes
  }
}

export function MailList({
  lang,
  sources,
  query,
  tick,
  title,
  countText,
  role,
  isSent,
  showBox,
  selected,
  notice,
  placeholder,
  search,
  mail,
  onToggleBoxes,
  onCompose,
  onOpen,
  onThreads,
}: {
  lang: Locale
  /** The folders to read: one, or one per connected mailbox. */
  sources: Source[]
  query: string
  /** Bumped when new mail arrives or a message changed: the list asks again. */
  tick: number
  title: string
  countText: string | null
  /** The open folder's role: the Inbox (and a filtered Archive) shows "Needs you". */
  role: string
  /** Sent and Drafts show who it went to rather than who sent it. */
  isSent: boolean
  /** Merged lists name each row's mailbox. */
  showBox: boolean
  selected: { address: string; folder: string; uid: number } | null
  notice: string | null
  /** Shown in place of the rows when there is nothing to read (a mailbox not connected). */
  placeholder?: React.ReactNode
  /** The search field and compose button below `lg`, where the toolbar is out of sight. */
  search: SearchProps
  /** The classifier's context and the filter menus; null until they load (the list still reads). */
  mail: MailContext | null
  onToggleBoxes: () => void
  onCompose: () => void
  onOpen: (row: MailRow, thread: MailRow[]) => void
  /** The conversations now on screen, so the open message can find its own. */
  onThreads: (threads: Thread<MailRow>[]) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [page, setPage] = useState(0)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [dept, setDept] = useState(() => remembered(DEPT_KEY))
  const [repo, setRepo] = useState(() => remembered(REPO_KEY))
  const [data, setData] = useState<{ items: MailRow[]; hasMore: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = sources.map((s) => `${s.address}\u0000${s.folder}`).join("|")

  // A saved pick that is no longer on a menu counts as All.
  const deptValue = dept === "all" || !mail || mail.depts.some((d) => d.name === dept) ? dept : "all"
  const repoValue = repo === "all" || !mail || mail.repos.some((r) => r.name === repo) ? repo : "all"
  const filtered = deptValue !== "all" || repoValue !== "all"

  // A new folder, mailbox, search or filter starts at the first page.
  useEffect(() => {
    setPage(0)
    setData(null)
  }, [key, query, filtered])

  useEffect(() => {
    if (sources.length === 0) return
    let live = true
    setError(null)
    const pages = filtered ? FILTER_PAGES : [page]
    void Promise.allSettled(sources.flatMap((s) => pages.map((p) => mailList(s.address, s.folder, p, query).then((pg: MailPage) => ({ ...s, page: pg }))))).then((all) => {
      if (!live) return
      const ok = all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
      if (ok.length === 0) {
        const bad = all.find((r) => r.status === "rejected")
        setError(t(bad && bad.status === "rejected" ? errorText(bad.reason) : copy.errors.failed))
        return
      }
      const merged = mergePages(ok)
      setData(filtered ? { ...merged, hasMore: false } : merged)
    })
    return () => {
      live = false
    }
    // `sources` is read through its key; `t` changes only with the language, which re-renders the page anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, page, query, tick, filtered])

  const all: Thread<MailRow>[] = useMemo(() => (data ? threadsAcross(data.items) : []), [data])
  useEffect(() => onThreads(all), [all, onThreads])

  const now = useMemo(() => Date.now(), [data])
  const ctx = useMemo(() => (mail ? { ...mail.ctx, now } : null), [mail, now])
  // Each conversation's department and repo, then the filters.
  const classes = useMemo(() => new Map(all.map((th) => [rowKey(th.latest.address, th.latest.folder, th.latest.uid), ctx ? classifyThread(th, ctx) : null])), [all, ctx])
  const classOf = (th: Thread<MailRow>): Class | null => classes.get(rowKey(th.latest.address, th.latest.folder, th.latest.uid)) ?? null
  const kept = useMemo(
    () =>
      all.filter((th) => {
        const c = classes.get(rowKey(th.latest.address, th.latest.folder, th.latest.uid))
        return (deptValue === "all" || c?.dept === deptValue) && (repoValue === "all" || c?.repo === repoValue)
      }),
    [all, classes, deptValue, repoValue],
  )
  const incoming = role === "inbox" || (role === "archive" && filtered)
  const needs = useMemo(() => (ctx && incoming && !query && !isSent ? needsYou(kept, ctx) : []), [ctx, incoming, query, isSent, kept])
  const needsKeys = new Set(needs.map((n) => rowKey(n.thread.latest.address, n.thread.latest.folder, n.thread.latest.uid)))
  const rest = (unreadOnly ? kept.filter((th) => th.unread > 0) : kept).filter((th) => !needsKeys.has(rowKey(th.latest.address, th.latest.folder, th.latest.uid)))
  const tags = !filtered && !!ctx && !isSent

  const boxLabel = (address: string) => t(copy[MAILBOXES.find((m) => m.address === address)?.role === "sales" ? "sales" : "general"])
  const deptTitle = (name: string) => {
    const d = mail?.depts.find((x) => x.name === name)
    return d ? t(d.title) : name
  }

  function item(th: Thread<MailRow>, focus?: Focus) {
    const m = th.latest
    const other = isSent ? m.to[0] : m.from
    const unread = th.unread > 0 && !isSent
    const on = !!selected && th.items.some((x) => rowKey(x.address, x.folder, x.uid) === rowKey(selected.address, selected.folder, selected.uid))
    const muted = on ? "text-white/80" : "text-muted-foreground"
    const c = tags ? classOf(th) : null
    const chip = cn("rounded-full px-1.5 text-[11px] leading-5", on ? "bg-white/20" : "bg-muted text-muted-foreground")
    const hasChips = !!focus || !!c?.dept || !!c?.repo
    return (
      <li key={rowKey(m.address, m.folder, m.uid)} className="border-border/50 border-b last:border-0">
        <button
          type="button"
          aria-current={on ? "true" : undefined}
          onClick={() => onOpen(m, th.items)}
          className={cn("flex w-full min-w-0 items-start gap-1.5 rounded-xl px-2 py-2.5 text-start transition-colors", on ? "bg-blue-500 text-white dark:bg-blue-600" : "hover:bg-muted/60")}
        >
          <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", unread ? (on ? "bg-white" : "bg-blue-500") : "bg-transparent")} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-baseline gap-2">
              <span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "font-bold" : "font-semibold")} dir="auto">
                <bdi>{who(other, t(copy.unknownSender))}</bdi>
              </span>
              {th.items.length > 1 && <span className={cn("shrink-0 rounded-full px-1.5 text-xs", on ? "bg-white/20" : "bg-muted text-muted-foreground")}>{th.items.length}</span>}
              <span className={cn("flex shrink-0 items-center gap-1 text-xs", muted)}>
                {showBox && <span>{boxLabel(m.address)} ·</span>}
                <span>{whenShort(m.date, now, lang)}</span>
              </span>
            </span>
            <span className="flex items-center gap-1 text-sm">
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {m.subject || t(copy.noSubject)}
              </span>
              {th.hasAttachments && <Paperclip aria-label={t(copy.hasAttachment)} className={cn("size-3.5 shrink-0", muted)} />}
            </span>
            {m.snippet && (
              <span className={cn("line-clamp-2 text-sm", muted)} dir="auto">
                {m.snippet}
              </span>
            )}
            {hasChips && (
              <span className="mt-0.5 flex flex-wrap items-center gap-1">
                {focus?.reasons.map((r) => (
                  <span key={r} className={chip}>
                    {r === "sprint" && focus.issue ? <bdi dir="ltr">{`#${focus.issue.split("#").pop()} · `}</bdi> : null}
                    {t(r === "waiting" ? copy.chipWaiting : r === "sprint" ? copy.chipSprint : r === "known" ? copy.chipKnown : copy.chipMoney)}
                  </span>
                ))}
                {c?.dept && <span className={chip}>{deptTitle(c.dept)}</span>}
                {c?.repo && (
                  <span className={chip} dir="ltr">
                    {c.repo}
                  </span>
                )}
              </span>
            )}
          </span>
        </button>
      </li>
    )
  }

  return (
    <>
      <header className="border-border/60 flex shrink-0 flex-col gap-2 border-b px-3 py-2.5">
        <div className="flex items-center gap-1">
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.showMailboxes)} title={t(copy.mailboxes)} onClick={onToggleBoxes}>
            <PanelLeft className="rtl:-scale-x-100" />
          </Button>
          <div className="min-w-0 flex-1 px-1">
            <h1 className="truncate text-base leading-tight font-bold" dir="auto">
              {title}
            </h1>
            {countText && <p className="text-muted-foreground truncate text-xs">{countText}</p>}
          </div>
          <Button
            type="button"
            size="icon-sm"
            variant={unreadOnly ? "secondary" : "ghost"}
            aria-pressed={unreadOnly}
            aria-label={t(unreadOnly ? copy.showAll : copy.unreadOnly)}
            title={t(unreadOnly ? copy.showAll : copy.unreadOnly)}
            onClick={() => setUnreadOnly((v) => !v)}
          >
            <ListFilter />
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.newMessage)} title={t(copy.newMessage)} onClick={onCompose} className="lg:hidden">
            <SquarePen />
          </Button>
        </div>
        <SearchField s={search} isAr={isAr} className="2xl:hidden" />
        {mail && (
          <div className="text-foreground/80 -mx-1 flex min-w-0 items-center gap-1 text-sm">
            <DepartmentSelect
              isAr={isAr}
              options={mail.depts}
              value={deptValue}
              onChange={(v) => {
                setDept(v)
                remember(DEPT_KEY, v)
              }}
              all={copy.allDepartments}
            />
            <RepoFilter
              isAr={isAr}
              repos={mail.repos}
              value={repoValue}
              onChange={(v) => {
                setRepo(v)
                remember(REPO_KEY, v)
              }}
            />
          </div>
        )}
      </header>

      {notice && (
        <p role="status" className="text-muted-foreground shrink-0 px-4 py-2 text-sm">
          {notice}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {sources.length === 0 ? (
          placeholder
        ) : error ? (
          <p role="alert" className="text-destructive px-4 py-3 text-sm">
            {error}
          </p>
        ) : data === null ? (
          <p className="text-muted-foreground px-4 py-3 text-sm">{t(copy.loading)}</p>
        ) : rest.length === 0 && needs.length === 0 ? (
          <p className="text-muted-foreground px-4 py-3 text-sm">{t(query || filtered ? copy.noResults : copy.empty)}</p>
        ) : (
          <>
            {needs.length > 0 && (
              <section aria-label={t(copy.needsYou)}>
                <h2 className="text-muted-foreground px-4 pt-2 pb-0.5 text-xs font-semibold">{t(copy.needsYou)}</h2>
                <ul className="px-2 py-1">{needs.map((n) => item(n.thread, n.focus))}</ul>
              </section>
            )}
            <ul className="px-2 py-1">{rest.map((th) => item(th))}</ul>
          </>
        )}

        {!filtered && (page > 0 || data?.hasMore) && (
          <div className="flex gap-1 px-3 py-2">
            {page > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setPage(page - 1)}>
                {t(copy.newer)}
              </Button>
            )}
            {data?.hasMore && (
              <Button variant="ghost" size="sm" onClick={() => setPage(page + 1)}>
                {t(copy.older)}
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  )
}

/** `▤ Repository ▾`: the home composer's repo pill, with "All repos" first. */
function RepoFilter({ isAr, repos, value, onChange }: { isAr: boolean; repos: readonly RepoEntry[]; value: string; onChange: (repo: string) => void }) {
  const t = tr(isAr)
  const [open, setOpen] = useState(false)
  const current = repos.find((r) => r.name === value)
  const pick = (name: string) => {
    setOpen(false)
    if (name !== value) onChange(name)
  }
  if (repos.length === 0) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t(menuCopy.repository)} className={trigger}>
          {current ? <RepoLogo name={current.name} className="size-4 shrink-0" /> : <LayoutGridIcon className="size-4 shrink-0" aria-hidden />}
          <span dir={current ? "ltr" : undefined} className="truncate">
            {current ? repoLabel(current) : t(copy.allRepos)}
          </span>
          <ChevronDownIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" dir={isAr ? "rtl" : "ltr"} className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
        <ul className="max-h-64 overflow-y-auto">
          <li>
            <button type="button" onClick={() => pick("all")} className={menuRow}>
              <LayoutGridIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate">{t(copy.allRepos)}</span>
              {value === "all" && <CheckIcon className="size-4 shrink-0" aria-hidden />}
            </button>
          </li>
          {repos.map((r) => (
            <li key={r.name}>
              <button type="button" onClick={() => pick(r.name)} className={menuRow}>
                <RepoLogo name={r.name} className="size-4 shrink-0" />
                <span dir="ltr" className="flex-1 truncate text-start">
                  {repoLabel(r)}
                </span>
                {r.name === value && <CheckIcon className="size-4 shrink-0" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
