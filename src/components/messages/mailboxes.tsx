"use client"

// The mailbox pane, Apple Mail's left column: six generic folders (Inbox, Drafts, Sent, Archive, Junk,
// Trash), each spanning every connected account with the counts summed, and the Office (Calendar, Notes,
// Contacts, the accounts as one quiet row, today's events) directly under the folders, so the rest of the
// office is visible from the mail; the whole column is one scroller. `folders` and `counts` arrive narrowed to
// the mailbox filter's pick, so the sums follow it. `useMailboxes` holds the folders and counts of every connected account; counts ask again with
// `tick` (new mail, a read, a move).
import { Archive, CalendarDays, ChevronDown, ChevronLeft, FileText, Folder, Inbox, NotebookText, Send, ShieldX, Trash2, Users } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { calendarHref, messagesHref } from "../shell/nav"
import { mailCounts, mailFolders } from "./actions"
import { copy, MAILBOXES } from "./config"
import { ALL_FOLDERS, type AllFolder, boxOf, countOf, folderByRole } from "./route"
import { TodayEvents } from "./today"
import type { FolderCount, FolderRole, MailAccount, MailFolder } from "./types"

const INBOX_ONLY: MailFolder[] = [{ name: "INBOX", label: "INBOX", role: "inbox" }]

/** The folders and the counts of every connected account, by address. */
export function useMailboxes(accounts: MailAccount[] | null, tick: number): { folders: Record<string, MailFolder[]>; counts: Record<string, FolderCount[]> } {
  const [folders, setFolders] = useState<Record<string, MailFolder[]>>({})
  const [counts, setCounts] = useState<Record<string, FolderCount[]>>({})
  const connected = (accounts ?? []).filter((a) => a.connected).map((a) => a.address)
  const key = connected.join("|")

  useEffect(() => {
    let live = true
    for (const address of connected) {
      mailFolders(address)
        .then((f) => live && setFolders((cur) => ({ ...cur, [address]: f.length ? f : INBOX_ONLY })))
        .catch(() => live && setFolders((cur) => ({ ...cur, [address]: INBOX_ONLY })))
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
        .then((c) => live && setCounts((cur) => ({ ...cur, [address]: c })))
        .catch(() => {})
    }
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  return { folders, counts }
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
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn("flex min-h-8 items-center gap-2 rounded-lg px-2 py-1 text-sm transition-colors", on ? "bg-primary/10 text-foreground font-medium" : "text-foreground/80 hover:bg-muted")}
    >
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
  onBack,
  onConnect,
  onDisconnect,
}: {
  lang: Locale
  accounts: MailAccount[] | null
  folders: Record<string, MailFolder[]>
  counts: Record<string, FolderCount[]>
  /** The open folder's role, or null when the open folder is none of the six. */
  current: AllFolder | null
  /** Below `lg` the pane is the whole screen: the chevron returns to the list. */
  onBack: () => void
  onConnect: (address: string) => void
  onDisconnect: (address: string) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const connected = (accounts ?? []).filter((a) => a.connected).map((a) => a.address)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
    <nav aria-label={t(copy.mailboxes)} className="flex shrink-0 flex-col gap-0.5 p-2">
      <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.back)} title={t(copy.back)} onClick={onBack} className="mb-1 self-start lg:hidden">
        <ChevronLeft className="rtl:rotate-180" />
      </Button>

      {ALL_FOLDERS.map((role) => (
        <Row key={role} href={messagesHref(lang, "all", role)} on={current === role} icon={ICONS[role]} label={t(copy[role])} count={roleCount(role, folders, counts)} />
      ))}
    </nav>

    {/* The office sits right under the folders (one scroller for the column): calendar, notes, contacts, the accounts, and today's events and meetings. */}
    <section aria-label={t(copy.office)} className="border-border/60 flex shrink-0 flex-col gap-0.5 border-t p-2">
      <Heading>{t(copy.office)}</Heading>
      <Row href={calendarHref(lang)} on={false} icon={CalendarDays} label={t(copy.calendar)} />
      <Row href={`/${lang}/notes/`} on={false} icon={NotebookText} label={t(copy.notes)} />
      <Row href={`/${lang}/contacts/`} on={false} icon={Users} label={t(copy.contacts)} />
      <div className="flex flex-wrap items-center gap-x-1 px-1 py-1" dir="ltr">
        {MAILBOXES.map((m) => {
          const account = accounts?.find((a) => a.address === m.address)
          return (
            <DropdownMenu key={m.address}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`${t(copy.account)}: ${m.address}`}
                  title={m.address}
                  className="text-muted-foreground hover:text-foreground hover:bg-muted flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-colors"
                >
                  <span aria-hidden className={cn("size-1.5 rounded-full", account?.connected ? "bg-green-500" : "bg-muted-foreground/40")} />
                  <span>{boxOf(m.address)}@</span>
                  <ChevronDown aria-hidden className="size-3 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {account?.connected ? (
                  <DropdownMenuItem onSelect={() => onDisconnect(m.address)}>{t(copy.disconnect)}</DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => onConnect(m.address)}>{t(copy.connect)}</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        })}
      </div>
      <Heading>{t(copy.today)}</Heading>
      <TodayEvents lang={lang} addresses={connected} />
    </section>
    </div>
  )
}
