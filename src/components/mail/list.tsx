"use client"

// The middle pane: one folder (or, for All Inboxes / Sent / Drafts, the same role of every connected
// mailbox merged) as conversations. Header: the folder's name and "N messages, M unread". A row has the
// blue unread dot in the gutter, the sender, the mailbox and time at the end, the subject and two lines of
// snippet; the open one is filled blue, as in Apple Mail. Older/Newer page under. The search words come
// from the toolbar (`query`).
import { ListFilter, PanelLeft, Paperclip, SquarePen } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { mailList } from "./actions"
import { copy, MAILBOXES } from "./config"
import { errorText, mergePages, rowKey, type MailRow, threadsAcross, type Thread, whenShort, who } from "./pure"
import { SearchField, type SearchProps } from "./toolbar"
import type { MailPage } from "./types"

export interface Source {
  address: string
  folder: string
}

export function MailList({
  lang,
  sources,
  query,
  tick,
  title,
  countText,
  isSent,
  showBox,
  selected,
  notice,
  placeholder,
  search,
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
  const [data, setData] = useState<{ items: MailRow[]; hasMore: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = sources.map((s) => `${s.address}\u0000${s.folder}`).join("|")

  // A new folder, mailbox or search starts at the first page.
  useEffect(() => {
    setPage(0)
    setData(null)
  }, [key, query])

  useEffect(() => {
    if (sources.length === 0) return
    let live = true
    setError(null)
    void Promise.allSettled(sources.map((s) => mailList(s.address, s.folder, page, query).then((p: MailPage) => ({ ...s, page: p })))).then((all) => {
      if (!live) return
      const ok = all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
      if (ok.length === 0) {
        const bad = all.find((r) => r.status === "rejected")
        setError(t(bad && bad.status === "rejected" ? errorText(bad.reason) : copy.errors.failed))
        return
      }
      setData(mergePages(ok))
    })
    return () => {
      live = false
    }
    // `sources` is read through its key; `t` changes only with the language, which re-renders the page anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, page, query, tick])

  const all: Thread<MailRow>[] = useMemo(() => (data ? threadsAcross(data.items) : []), [data])
  useEffect(() => onThreads(all), [all, onThreads])
  const rows = unreadOnly ? all.filter((th) => th.unread > 0) : all
  const now = Date.now()
  const boxLabel = (address: string) => t(copy[MAILBOXES.find((m) => m.address === address)?.role === "sales" ? "sales" : "general"])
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
        ) : rows.length === 0 ? (
          <p className="text-muted-foreground px-4 py-3 text-sm">{t(query ? copy.noResults : copy.empty)}</p>
        ) : (
          <ul className="px-2 py-1">
            {rows.map((th) => {
              const m = th.latest
              const other = isSent ? m.to[0] : m.from
              const unread = th.unread > 0 && !isSent
              const on = !!selected && th.items.some((x) => rowKey(x.address, x.folder, x.uid) === rowKey(selected.address, selected.folder, selected.uid))
              const muted = on ? "text-white/80" : "text-muted-foreground"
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
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {(page > 0 || data?.hasMore) && (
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
