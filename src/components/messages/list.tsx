"use client"

// The middle pane: one folder (or the same role of every connected mailbox merged) as conversations.
// Header: the folder's name and "N messages, M unread"; under it the mailbox and repo pills (the home
// composer's select; the mailbox is owned by the page, which narrows `sources`; both are kept in
// localStorage for this page only, never in Settings). A row has the blue
// unread dot in the gutter, the sender, the mailbox and time at the end, the subject and two lines of
// snippet; the open one is filled blue, as in Apple Mail. In the Inbox a flat "Needs you" group of up to
// five conversations sits above the rest, each with chips saying why. While the repo filter is on the list
// reads pages 0-3 of every source at once and Older/Newer step aside; otherwise they page under (a
// mailbox pick only narrows the sources, so paging stays).
// The search words come from the toolbar (`query`).
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import type { DepartmentOption } from "../chat/department-select"
import type { RepoEntry } from "../chat/types"
import { prefetchBody } from "./memo"
import { ROW } from "./styles"
import { copy } from "./config"
import { ListHeader } from "./list-header"
import { useListData } from "./use-list"
import { MailListSkeleton } from "./loading"
import { ThreadRow } from "./thread-row"
import { needsAnswer, needsCount, threadTriage } from "./triage-pure"
import { useTriage } from "./use-triage"
import { classifyThread, type Class, type Ctx, type Focus, needsYou } from "./context"
import { rowKey } from "./route"
import { REPO_KEY, remember, remembered } from "./remember"
import type { MailRow, Thread } from "./types"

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
  box,
  boxes,
  onBox,
  selected,
  notice,
  placeholder,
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
  /** The mailbox pill's value: a `box` id (`hi`), or null for All. */
  box: string | null
  /** The addresses the pill offers. */
  boxes: string[]
  onBox: (box: string | null) => void
  selected: { address: string; folder: string; uid: number } | null
  notice: string | null
  /** Shown in place of the rows when there is nothing to read (a mailbox not connected). */
  placeholder?: React.ReactNode
  /** The classifier's context and the filter menus; null until they load (the list still reads). */
  mail: MailContext | null
  onToggleBoxes: () => void
  onCompose: () => void
  onOpen: (row: MailRow, thread: MailRow[]) => void
  /** The conversations now on screen, so the open message can find its own. */
  onThreads: (threads: Thread[]) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [repo, setRepo] = useState(() => remembered(REPO_KEY))
  const key = sources.map((s) => `${s.address}\u0000${s.folder}`).join("|")

  // A saved pick that is no longer on a menu counts as All.
  const repoValue = repo === "all" || !mail || mail.repos.some((r) => r.name === repo) ? repo : "all"
  const filtered = repoValue !== "all"

  // The triage file's "Needs an answer" filter: only in an inbox, and only where the file says anything. It reads as deep as
  // the repo filter does, so the oldest unanswered messages are not hidden on page two.
  const triage = useTriage(tick)
  const [needsOnly, setNeedsOnly] = useState(false)
  const addresses = useMemo(() => sources.map((s) => s.address), [sources])
  const needCount = needsCount(triage, addresses)
  const showNeeds = role === "inbox" && !isSent && triage.size > 0
  const needsOn = needsOnly && showNeeds
  const deep = filtered || needsOn

  // A new folder, mailbox, search or filter starts at the first page (the page belongs to the base it was set under).
  const base = `${key}\u0001${query}\u0001${deep}`
  const [paged, setPaged] = useState({ base: "", n: 0 })
  const page = paged.base === base ? paged.n : 0
  const setPage = (n: number) => setPaged({ base, n })

  // What shows now, and why there is nothing to show (see use-list).
  const { data, error } = useListData(sources, query, page, deep, isAr, tick)

  const all: Thread[] = useMemo(() => data?.threads ?? [], [data])
  useEffect(() => onThreads(all), [all, onThreads])

  const now = useMemo(() => Date.now(), [data])
  const ctx = useMemo(() => (mail ? { ...mail.ctx, now } : null), [mail, now])
  // Each conversation's department and repo, then the filters.
  const classes = useMemo(() => new Map(all.map((th) => [rowKey(th.latest.address, th.latest.folder, th.latest.uid), ctx ? classifyThread(th, ctx) : null])), [all, ctx])
  const classOf = (th: Thread): Class | null => classes.get(rowKey(th.latest.address, th.latest.folder, th.latest.uid)) ?? null
  const kept = useMemo(
    () =>
      all.filter((th) => {
        const c = classes.get(rowKey(th.latest.address, th.latest.folder, th.latest.uid))
        return repoValue === "all" || c?.repo === repoValue
      }),
    [all, classes, repoValue],
  )
  const incoming = role === "inbox" || (role === "archive" && filtered)
  const needs = useMemo(() => (ctx && incoming && !query && !isSent && !needsOn ? needsYou(kept, ctx) : []), [ctx, incoming, query, isSent, kept, needsOn])
  const needsKeys = new Set(needs.map((n) => rowKey(n.thread.latest.address, n.thread.latest.folder, n.thread.latest.uid)))
  const pool = unreadOnly ? kept.filter((th) => th.unread > 0) : kept
  const rest = (needsOn ? needsAnswer(pool, triage) : pool).filter((th) => !needsKeys.has(rowKey(th.latest.address, th.latest.folder, th.latest.uid)))
  const tags = !filtered && !!ctx && !isSent

  // Warm the bodies of messages already read: the one the pointer rests on (120 ms) and the three after the open one.
  // Fetched ahead with peek: an unread message stays unread until it is opened.
  const warmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onWarm = useCallback((row: MailRow) => {
    if (warmTimer.current) clearTimeout(warmTimer.current)
    warmTimer.current = setTimeout(() => prefetchBody(row.address, row.folder, row.uid, row.seen), 120)
  }, [])
  useEffect(() => () => void (warmTimer.current && clearTimeout(warmTimer.current)), [])
  const order = useMemo(() => [...needs.map((n) => n.thread), ...rest], [needs, rest])
  useEffect(() => {
    if (!selected) return
    const at = order.findIndex((th) => th.items.some((x) => rowKey(x.address, x.folder, x.uid) === rowKey(selected.address, selected.folder, selected.uid)))
    if (at < 0) return
    const id = setTimeout(() => order.slice(at + 1, at + 4).forEach((th) => prefetchBody(th.latest.address, th.latest.folder, th.latest.uid, th.latest.seen)), 300)
    return () => clearTimeout(id)
  }, [selected, order])

  const item = (th: Thread, focus?: Focus) => (
    <ThreadRow
      key={rowKey(th.latest.address, th.latest.folder, th.latest.uid)}
      th={th}
      focus={focus}
      c={tags ? classOf(th) : null}
      triage={threadTriage(triage, th)}
      lang={lang}
      now={now}
      isSent={isSent}
      showBox={showBox}
      selected={selected}
      depts={mail?.depts}
      onOpen={onOpen}
      onWarm={onWarm}
    />
  )

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ListHeader
          lang={lang}
          title={title}
          countText={countText}
          unreadOnly={unreadOnly}
          onUnreadOnly={() => setUnreadOnly((v) => !v)}
          needs={showNeeds ? { on: needsOn, count: needCount } : undefined}
          onNeeds={() => setNeedsOnly((v) => !v)}
          box={box}
          boxes={boxes}
          onBox={onBox}
          mail={mail}
          repo={repoValue === "all" ? null : repoValue}
          onRepo={(v) => {
            setRepo(v ?? "all")
            remember(REPO_KEY, v ?? "all")
          }}
          onToggleBoxes={onToggleBoxes}
          onCompose={onCompose}
        />

        {notice && (
          <p role="status" className="text-muted-foreground px-4 py-2 text-sm">
            {notice}
          </p>
        )}

        {sources.length === 0 ? (
          placeholder
        ) : error && !data ? (
          <p role="alert" className="text-destructive px-4 py-3 text-sm">
            {error}
          </p>
        ) : data === null ? (
          <MailListSkeleton />
        ) : rest.length === 0 && needs.length === 0 ? (
          <p className="text-muted-foreground px-4 py-3 text-sm">{t(query || deep ? copy.noResults : copy.empty)}</p>
        ) : (
          <>
            {needs.length > 0 && (
              <section aria-label={t(copy.needsYou)}>
                <h2 className="text-muted-foreground px-4 pt-2 pb-0.5 text-xs font-semibold">{t(copy.needsYou)}</h2>
                <ul className={ROW.list}>{needs.map((n) => item(n.thread, n.focus))}</ul>
              </section>
            )}
            <ul className={ROW.list}>{rest.map((th) => item(th))}</ul>
          </>
        )}

        {!deep && (page > 0 || data?.hasMore) && (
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
