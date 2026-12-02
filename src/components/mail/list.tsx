"use client"

// The list of one folder: one search box on top, conversations (threads) below, Older/Newer under. A row
// is a conversation: the newest message's sender and subject, a count when there is more than one.
import { Paperclip, Search, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { mailList } from "./actions"
import { copy } from "./config"
import { errorText, threads, type Thread, whenShort, who } from "./pure"
import type { MailPage, MailSummary } from "./types"

export function MailList({
  address,
  folder,
  isSent,
  lang,
  tick,
  onOpen,
  onDisconnect,
}: {
  address: string
  folder: string
  /** Sent and Drafts show who it went to rather than who sent it. */
  isSent: boolean
  lang: Locale
  /** Bumped when new mail arrives: the list asks again. */
  tick: number
  onOpen: (uid: number, thread: MailSummary[]) => void
  onDisconnect: () => void
}) {
  const t = tr(lang === "ar")
  const [page, setPage] = useState(0)
  const [typed, setTyped] = useState("")
  const [query, setQuery] = useState("")
  const [data, setData] = useState<MailPage | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A new folder, mailbox or search starts at the first page.
  useEffect(() => {
    setPage(0)
  }, [address, folder, query])
  useEffect(() => {
    setTyped("")
    setQuery("")
  }, [address, folder])

  useEffect(() => {
    let live = true
    setError(null)
    mailList(address, folder, page, query)
      .then((p) => live && setData(p))
      .catch((e) => live && setError(t(errorText(e))))
    return () => {
      live = false
    }
    // `t` changes only with the language, which re-renders the page anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, folder, page, query, tick])

  const rows: Thread[] = useMemo(() => (data ? threads(data.items) : []), [data])
  const now = Date.now()
  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(typed.trim())
        }}
        className="relative"
      >
        <Search aria-hidden className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2" />
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          dir="auto"
          autoComplete="off"
          spellCheck={false}
          placeholder={t(copy.search)}
          aria-label={t(copy.search)}
          className="dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 h-10 w-full rounded-full border bg-transparent ps-9 pe-10 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
        />
        {(typed || query) && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t(copy.clearSearch)}
            title={t(copy.clearSearch)}
            onClick={() => {
              setTyped("")
              setQuery("")
            }}
            className="absolute end-1 top-1/2 -translate-y-1/2 rounded-full"
          >
            <X />
          </Button>
        )}
      </form>

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : data === null ? (
        <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t(query ? copy.noResults : copy.empty)}</p>
      ) : (
        <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
          {rows.map((th) => {
            const m = th.latest
            const other = isSent ? m.to[0] : m.from
            const unread = th.unread > 0
            return (
              <li key={th.key}>
                <button
                  type="button"
                  onClick={() => onOpen(m.uid, th.items)}
                  className="hover:bg-muted/50 flex w-full min-w-0 items-start gap-3 px-4 py-3.5 text-start transition-colors"
                >
                  <span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", unread && !isSent ? "bg-sky-500" : "bg-transparent")} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("flex items-center gap-2", unread && !isSent ? "font-semibold" : "font-medium")}>
                      <span className="truncate" dir="auto">
                        <bdi>{who(other, t(copy.unknownSender))}</bdi>
                      </span>
                      {th.items.length > 1 && (
                        <span className="text-muted-foreground bg-muted shrink-0 rounded-full px-1.5 text-xs font-normal">{th.items.length}</span>
                      )}
                    </span>
                    <span className="truncate text-sm" dir="auto">
                      {m.subject || t(copy.noSubject)}
                    </span>
                    {m.snippet && (
                      <span className="text-muted-foreground line-clamp-1 text-sm" dir="auto">
                        {m.snippet}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground flex shrink-0 flex-col items-end gap-1 text-xs">
                    <span>{whenShort(m.date, now, lang)}</span>
                    {th.hasAttachments && <Paperclip aria-label={t(copy.hasAttachment)} className="size-3.5" />}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1">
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
        <button type="button" onClick={onDisconnect} className="text-muted-foreground hover:text-foreground text-xs transition-colors">
          {t(copy.disconnect)}
        </button>
      </div>
    </div>
  )
}
