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
import { ListFilter, MailIcon, PanelLeft, SquarePen } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { type DepartmentOption, MenuSelect } from "../chat/department-select"
import { RepoIcon } from "../chat/repo-logo"
import { repoLabel } from "../chat/repos"
import type { RepoEntry } from "../chat/types"
import { copy as menuCopy } from "../menu/config"
import { mailList, mailMerge } from "./actions"
import { diskPage, getList, type ListSnap, listKey, prefetchBody, putCounts, putFolders, putList } from "./memo"
import { glass, LIST_HEAD, ROW } from "./styles"
import { copy, MAILBOXES } from "./config"
import { MailListSkeleton } from "./loading"
import { ThreadRow } from "./thread-row"
import { classifyThread, type Class, type Ctx, type Focus, needsYou } from "./context"
import { boxOf, rowKey } from "./route"
import { REPO_KEY, remember, remembered } from "./remember"
import { SearchField, type SearchProps } from "./toolbar"
import type { MailPage, MailRow, Thread } from "./types"
import { errorText } from "./words"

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
  onBox,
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
  /** The mailbox pill's value: a `box` id (`hi`), or null for All. */
  box: string | null
  onBox: (box: string | null) => void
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
  onThreads: (threads: Thread[]) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [repo, setRepo] = useState(() => remembered(REPO_KEY))
  const [fresh, setFresh] = useState<{ k: string; snap: ListSnap } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = sources.map((s) => `${s.address}\u0000${s.folder}`).join("|")

  // A saved pick that is no longer on a menu counts as All.
  const repoValue = repo === "all" || !mail || mail.repos.some((r) => r.name === repo) ? repo : "all"
  const filtered = repoValue !== "all"

  // A new folder, mailbox, search or filter starts at the first page (the page belongs to the base it was set under).
  const base = `${key}\u0001${query}\u0001${filtered}`
  const [paged, setPaged] = useState({ base: "", n: 0 })
  const page = paged.base === base ? paged.n : 0
  const setPage = (n: number) => setPaged({ base, n })

  // What shows now: this key's answer from this render, else the last one this session read for it (instant), else the disk copy
  // below, else nothing (the skeleton, after 150 ms).
  const k = listKey(sources, query, page, filtered)
  const [disk, setDisk] = useState<{ k: string; snap: ListSnap } | null>(null)
  const data: ListSnap | null = (fresh?.k === k ? fresh.snap : null) ?? getList(k) ?? (disk?.k === k ? disk.snap : null)

  // The disk copy of the first page (rust's `mailCached`), per source, merged as the fresh pages are.
  useEffect(() => {
    if (sources.length === 0 || query || filtered || page !== 0 || getList(k)) return
    let live = true
    void Promise.all(sources.map((s) => diskPage(s.address, s.folder).then((d) => (d ? { ...s, page: d.page, d } : null)))).then(async (all) => {
      const ok = all.flatMap((r) => (r ? [r] : []))
      if (!live || ok.length === 0) return
      for (const r of ok) {
        if (r.d.folders?.length) putFolders(r.address, r.d.folders)
        if (r.d.counts) putCounts(r.address, r.d.counts)
      }
      const merged = await mailMerge(
        ok.map(({ address, folder, page: pg }) => ({
          address,
          folder,
          page: pg,
        })),
      ).catch(() => null)
      if (live && merged && !getList(k))
        setDisk({
          k,
          snap: { hasMore: merged.hasMore, threads: merged.threads },
        })
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])

  // The fresh answer replaces the shown one in place: same keys, so the scroll and the open row stay put.
  useEffect(() => {
    if (sources.length === 0) return
    let live = true
    setError(null)
    const pages = filtered ? FILTER_PAGES : [page]
    void Promise.allSettled(
      sources.flatMap((s) =>
        pages.map((p) =>
          mailList(s.address, s.folder, p, query).then((pg: MailPage) => ({
            ...s,
            page: pg,
          })),
        ),
      ),
    ).then(async (all) => {
      if (!live) return
      const ok = all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
      if (ok.length === 0) {
        const bad = all.find((r) => r.status === "rejected")
        // A copy already on screen stays; the error shows only where there is nothing else.
        if (!getList(k)) setError(t(bad && bad.status === "rejected" ? errorText(bad.reason) : copy.errors.failed))
        return
      }
      // Rust puts the pages in order and groups them into conversations.
      const merged = await mailMerge(ok).catch(() => null)
      if (!live) return
      if (!merged) {
        if (!getList(k)) setError(t(copy.errors.failed))
        return
      }
      const snap = {
        hasMore: filtered ? false : merged.hasMore,
        threads: merged.threads,
      }
      putList(k, snap)
      setFresh({ k, snap })
    })
    return () => {
      live = false
    }
    // `sources` is read through its key; `t` changes only with the language, which re-renders the page anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, tick])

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
  const needs = useMemo(() => (ctx && incoming && !query && !isSent ? needsYou(kept, ctx) : []), [ctx, incoming, query, isSent, kept])
  const needsKeys = new Set(needs.map((n) => rowKey(n.thread.latest.address, n.thread.latest.folder, n.thread.latest.uid)))
  const rest = (unreadOnly ? kept.filter((th) => th.unread > 0) : kept).filter((th) => !needsKeys.has(rowKey(th.latest.address, th.latest.folder, th.latest.uid)))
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
        <header className={cn(LIST_HEAD, glass, "sticky top-0 z-10")}>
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
          <div className="text-foreground/80 -mx-1 flex min-w-0 items-center gap-1 text-sm">
            <MenuSelect
              isAr={isAr}
              label={t(copy.mailbox)}
              icon={<MailIcon className="size-4 shrink-0" aria-hidden />}
              allIcon={<MailIcon className="size-4 shrink-0" aria-hidden />}
              options={MAILBOXES.map((m) => ({
                key: boxOf(m.address),
                label: `${boxOf(m.address)}@`,
                icon: <MailIcon className="size-4 shrink-0" aria-hidden />,
                ltr: true,
              }))}
              value={box}
              onChange={onBox}
              allLabel={t(copy.all)}
            />
            {mail && mail.repos.length > 0 && (
              <MenuSelect
                isAr={isAr}
                label={t(menuCopy.repository)}
                icon={<RepoIcon className="size-4 shrink-0" />}
                allIcon={<RepoIcon className="size-4 shrink-0" />}
                options={mail.repos.map((r) => ({
                  key: r.name,
                  label: repoLabel(r),
                  icon: <RepoIcon className="size-4 shrink-0" />,
                  ltr: true,
                }))}
                value={repoValue === "all" ? null : repoValue}
                onChange={(v) => {
                  setRepo(v ?? "all")
                  remember(REPO_KEY, v ?? "all")
                }}
                allLabel={t(copy.all)}
              />
            )}
          </div>
        </header>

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
          <p className="text-muted-foreground px-4 py-3 text-sm">{t(query || filtered ? copy.noResults : copy.empty)}</p>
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
