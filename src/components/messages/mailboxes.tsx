"use client"

// The mailbox pane, Apple Mail's left column: six generic folders (Inbox, Drafts, Sent, Archive, Junk,
// Trash), each spanning every connected account with the counts summed, and the Office (Calendar with today's count,
// Contacts, Notes, Meetings, the sales Queue, a quiet "Connect mail accounts" row while an account is not connected, today's events) directly under the folders, so the rest of the
// office is visible from the mail; the whole column is one scroller. `folders` and `counts` arrive narrowed to
// the mailbox filter's pick, so the sums follow it. `useMailboxes` holds the folders and counts of every connected account; counts ask again with
// `tick` (new mail, a read, a move).
import { Archive, CalendarDays, ChevronLeft, FileText, Folder, Inbox, ListOrdered, NotebookText, Plug, Send, ShieldX, Trash2, Users, Video } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { calendarHref, messagesHref } from "../shell/nav"
import { mailCounts, mailFolders } from "./actions"
import { copy } from "./config"
import { allCounts, allFolders, diskPage, putCounts, putFolders } from "./memo"
import { SIDE_ROW } from "./styles"
import { ALL_FOLDERS, type AllFolder, countOf, folderByRole, offeredMailboxes } from "./route"
import { TodayEvents, useTodayEvents } from "./today"
import type { FolderCount, FolderRole, MailAccount, MailFolder } from "./types"

/** Settings › Mail, where the accounts are connected and disconnected. */
const SETTINGS_MAIL = (lang: string) => `/${lang}/settings/?view=mail`

const INBOX_ONLY: MailFolder[] = [{ name: "INBOX", label: "INBOX", role: "inbox" }]

/**
 * The folders and the counts of every connected account, by address. They start from what this session (or rust's disk copy) already
 * knew, so the pane is whole on the first paint; the server's answer then replaces them in place.
 */
export function useMailboxes(
  accounts: MailAccount[] | null,
  tick: number,
): {
  folders: Record<string, MailFolder[]>
  counts: Record<string, FolderCount[]>
} {
  const [folders, setFolders] = useState<Record<string, MailFolder[]>>(allFolders)
  const [counts, setCounts] = useState<Record<string, FolderCount[]>>(allCounts)
  const connected = (accounts ?? []).filter((a) => a.connected).map((a) => a.address)
  const key = connected.join("|")

  // Cold start (nothing in memory): the disk copy gives folders and counts before the server answers.
  useEffect(() => {
    let live = true
    for (const address of connected) {
      if (allFolders()[address]) continue
      void diskPage(address, "INBOX").then((d) => {
        if (!live || !d) return
        if (d.folders?.length) {
          putFolders(address, d.folders)
          setFolders((cur) => (cur[address] ? cur : { ...cur, [address]: d.folders! }))
        }
        if (d.counts) {
          putCounts(address, d.counts)
          setCounts((cur) => (cur[address] ? cur : { ...cur, [address]: d.counts! }))
        }
      })
    }
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    let live = true
    for (const address of connected) {
      mailFolders(address)
        .then((f) => {
          const list = f.length ? f : INBOX_ONLY
          putFolders(address, list)
          if (live) setFolders((cur) => ({ ...cur, [address]: list }))
        })
        .catch(() => live && setFolders((cur) => (cur[address] ? cur : { ...cur, [address]: INBOX_ONLY })))
    }
    return () => {
      live = false
    }
    // `connected` is read through its joined key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    let live = true
    for (const address of connected) {
      mailCounts(address)
        .then((c) => {
          putCounts(address, c)
          if (live) setCounts((cur) => ({ ...cur, [address]: c }))
        })
        .catch(() => {})
    }
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  // A mailbox that is not connected (any more) counts for nothing, whatever the memory holds.
  const only = <V,>(m: Record<string, V>): Record<string, V> => (accounts ? Object.fromEntries(Object.entries(m).filter(([a]) => connected.includes(a))) : m)
  return { folders: only(folders), counts: only(counts) }
}

const ICONS: Record<FolderRole, React.ComponentType<{ className?: string }>> = {
  inbox: Inbox,
  drafts: FileText,
  sent: Send,
  junk: ShieldX,
  trash: Trash2,
  archive: Archive,
  other: Folder,
}

/** The number beside a folder: unread for most, the total for Drafts (they are never "unread"). */
function badge(role: FolderRole, c: FolderCount | null): number {
  if (!c) return 0
  return role === "drafts" ? c.total : role === "sent" || role === "trash" ? 0 : c.unseen
}

/** The same number summed over every connected account's folder of that role. */
function roleCount(role: AllFolder, folders: Record<string, MailFolder[]>, counts: Record<string, FolderCount[]>): number {
  return Object.entries(folders).reduce((n, [address, list]) => {
    const name = folderByRole(list, role)
    return n + (name ? badge(role, countOf(counts[address], name)) : 0)
  }, 0)
}

function Row({ href, on, icon: Icon, label, count }: { href: string; on: boolean; icon: React.ComponentType<{ className?: string }>; label: string; count?: number }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={cn(SIDE_ROW, "transition-colors", on ? "bg-primary/10 text-foreground font-medium" : "text-foreground/80 hover:bg-muted")}>
      <Icon className={cn("size-4 shrink-0", on ? "text-blue-500" : "text-blue-500/80")} />
      <span className="min-w-0 flex-1 truncate" dir="auto">
        {label}
      </span>
      {!!count && <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{count.toLocaleString("en")}</span>}
    </Link>
  )
}

const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="text-muted-foreground px-2 pt-3 pb-1 text-xs font-semibold">{children}</h2>

export function Mailboxes({
  lang,
  accounts,
  folders,
  counts,
  current,
  screen,
  onBack,
}: {
  lang: Locale
  accounts: MailAccount[] | null
  folders: Record<string, MailFolder[]>
  counts: Record<string, FolderCount[]>
  /** The open folder's role, or null when the open folder is none of the six. */
  current: AllFolder | null
  /** The office screen that is open (messages, notes, calendar, contacts, meeting): its row is marked. */
  screen: string
  /** Below `lg` the pane is the whole screen: the chevron returns to the list. */
  onBack: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const connected = (accounts ?? []).filter((a) => a.connected).map((a) => a.address)
  // A mailbox that is not connected: one quiet row to Settings › Mail (connecting lives there).
  const missing = accounts !== null && offeredMailboxes(connected).some((a) => !connected.includes(a))
  const events = useTodayEvents(connected)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <nav aria-label={t(copy.mailboxes)} className="flex shrink-0 flex-col gap-0.5 p-2">
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.back)} title={t(copy.back)} onClick={onBack} className="mb-1 self-start lg:hidden">
          <ChevronLeft className="rtl:rotate-180" />
        </Button>

        {ALL_FOLDERS.map((role) => (
          <Row key={role} href={messagesHref(lang, "all", role)} on={screen === "messages" && current === role} icon={ICONS[role]} label={t(copy[role])} count={roleCount(role, folders, counts)} />
        ))}
      </nav>

      {/* The office sits right under the folders (one scroller for the column): calendar, notes, contacts, the accounts, and today's events and meetings. */}
      <section aria-label={t(copy.office)} className="border-border/60 flex shrink-0 flex-col gap-0.5 border-t p-2">
        <Heading>{t(copy.office)}</Heading>
        <Row href={calendarHref(lang)} on={screen === "calendar"} icon={CalendarDays} label={t(copy.calendar)} count={events?.length} />
        <Row href={`/${lang}/contacts/`} on={screen === "contacts"} icon={Users} label={t(copy.contacts)} />
        <Row href={`/${lang}/notes/`} on={screen === "notes"} icon={NotebookText} label={t(copy.notes)} />
        <Row href={`/${lang}/meeting/`} on={screen === "meeting"} icon={Video} label={t(copy.meetings)} />
        <Row href={`/${lang}/queue/`} on={screen === "queue"} icon={ListOrdered} label={t(copy.queue)} />
        {missing && (
          <Link href={SETTINGS_MAIL(lang)} className={cn(SIDE_ROW, "text-muted-foreground hover:bg-muted text-xs transition-colors")}>
            <Plug className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{t(copy.connectAccounts)}</span>
          </Link>
        )}
        <Heading>{t(copy.today)}</Heading>
        <TodayEvents lang={lang} events={events} />
      </section>
    </div>
  )
}
