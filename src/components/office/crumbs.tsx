"use client"

// The office's own breadcrumb: mail, calendar, notes, contacts and meetings are one place behind the mail icon on
// the tools row, so they never touch the sidebar. The line sits where Back sits on other screens and
// is the only way across: every level opens on its siblings (Messages ▾ › Inbox ▾; Contacts ▾ › General ▾).
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { ChevronDownIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import { defaultBox } from "../calendar/pure"
import { tr } from "../chat/config"
import { copy as mailCopy, MAILBOXES } from "../messages/config"
import { ALL_FOLDERS, addressOfBox, allFolderOf, boxOf, defaultMailbox, isAllBox, roleOf } from "../messages/pure"
import { useMailFolders } from "../messages/use-folders"
import { copy } from "../menu/config"
import { useDepartment } from "../menu/use-department"
import { noteLabel, notesHref } from "../notes/pure"
import { useNotes } from "../notes/use-notes"
import { CALENDAR_BOXES, CALENDAR_VIEWS, calendarHref, MESSAGES_BOXES, splitPath } from "../shell/nav"

interface Option {
  key: string
  label: string
  href: string
}

interface Crumb {
  label: string
  /** A plain link (no siblings to offer). */
  href?: string
  /** The siblings this level can switch to; the current one is marked. */
  options?: Option[]
  current?: string
  ltr?: boolean
}

export function OfficeCrumbs({ lang }: { lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const pathname = usePathname() ?? ""
  const params = useSearchParams()
  const { dept } = useDepartment()
  const { rest } = splitPath(pathname)
  const section = rest === "/calendar" || rest === "/meeting" ? "calendar" : rest === "/notes" ? "notes" : rest === "/contacts" ? "contacts" : "messages"

  // Contacts live in one mailbox's book; an old messages link may still name one.
  const mailBox = params.get("box") && MAILBOXES.some((m) => boxOf(m.address) === params.get("box")) ? params.get("box")! : boxOf(defaultMailbox(dept))
  const mailboxLabel = (b: string) => mailCopy[MAILBOXES.find((m) => boxOf(m.address) === b)?.role === "sales" ? "sales" : "general"]
  const folders = useMailFolders(section === "messages" ? addressOfBox(params.get("box")) : null)
  const { notes } = useNotes(section === "notes")

  const sections: Option[] = [
    { key: "messages", label: t(copy.messages), href: `/${lang}/messages/` },
    { key: "calendar", label: t(copy.calendar), href: `/${lang}/calendar/` },
    { key: "notes", label: t(copy.notes), href: `/${lang}/notes/` },
    { key: "contacts", label: t(copy.contacts), href: `/${lang}/contacts/` },
  ]
  const crumbs: Crumb[] = [{ label: sections.find((s) => s.key === section)!.label, options: sections, current: section }]
  const text = (l: { en: string; ar: string } | string) => (typeof l === "string" ? l : t(l))

  if (rest === "/messages") {
    // The six generic folders; no box is the merged Inbox, and an old `?box=hi&folder=X` shows that folder's role.
    const legacy = !!addressOfBox(params.get("box")) && !isAllBox(params.get("box"))
    const role = legacy ? (folders ? roleOf(folders, params.get("folder") || "INBOX") : null) : allFolderOf(params.get("folder"))
    const current = ALL_FOLDERS.find((r) => r === role)
    crumbs.push({
      label: current ? text(MESSAGES_BOXES.find((b) => b.id === current)!.label) : (params.get("folder") ?? "INBOX"),
      options: MESSAGES_BOXES.map((b) => ({ key: b.id, label: text(b.label), href: b.href(lang) })),
      current,
    })
  } else if (rest === "/contacts") {
    crumbs.push({
      label: text(mailboxLabel(mailBox)),
      options: MAILBOXES.map((m) => ({ key: boxOf(m.address), label: text(mailboxLabel(boxOf(m.address))), href: `/${lang}/contacts/?box=${boxOf(m.address)}` })),
      current: mailBox,
    })
  } else if (rest === "/calendar") {
    const v = params.get("view")
    const view = CALENDAR_VIEWS.some((x) => x.id === v) ? v! : "week"
    const b = params.get("box") ?? params.get("item")
    const box = CALENDAR_BOXES.some((x) => x.id === b) ? b! : defaultBox(dept)
    const day = params.get("d") ?? undefined
    crumbs.push({
      label: text(CALENDAR_VIEWS.find((x) => x.id === view)!.label),
      options: CALENDAR_VIEWS.map((x) => ({ key: x.id, label: text(x.label), href: calendarHref(lang, { view: x.id, day, box }) })),
      current: view,
    })
    crumbs.push({
      label: text(CALENDAR_BOXES.find((x) => x.id === box)!.label),
      options: CALENDAR_BOXES.map((x) => ({ key: x.id, label: text(x.label), href: calendarHref(lang, { view, day, box: x.id }) })),
      current: box,
    })
  } else if (rest === "/meeting") {
    // A call is reached from its event; the crumb names it, and Calendar above leads back.
    crumbs[0].href = `/${lang}/calendar/`
    const title = (params.get("t") ?? "").trim()
    if (title) crumbs.push({ label: title })
  } else if (rest === "/notes") {
    const open = params.get("f")
    const n = open ? notes?.find((x) => x.path === open) : null
    if (open)
      crumbs.push({
        label: n ? noteLabel(n, lang) : (open.split("/").pop() ?? open).replace(/\.md$/, ""),
        options: notes?.map((x) => ({ key: x.path, label: noteLabel(x, lang), href: notesHref(lang, x.path) })),
        current: open,
      })
  }

  const last = crumbs.length - 1
  return (
    <nav aria-label={t(copy.messages)} className="mb-4 flex min-w-0 flex-wrap items-center gap-1 text-sm">
      {crumbs.map((c, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1">
          {i > 0 && (
            <span aria-hidden className="text-muted-foreground/60 px-0.5">
              {isAr ? "‹" : "›"}
            </span>
          )}
          <CrumbItem crumb={c} here={i === last} />
        </span>
      ))}
    </nav>
  )
}

function CrumbItem({ crumb, here }: { crumb: Crumb; here: boolean }) {
  const tone = cn("max-w-56 truncate transition-colors", here ? "text-foreground" : "text-muted-foreground hover:text-foreground")
  if (!crumb.options?.length) {
    return crumb.href ? (
      <Link href={crumb.href} className={tone} dir="auto">
        {crumb.label}
      </Link>
    ) : (
      <span className={tone} aria-current={here ? "page" : undefined} dir="auto">
        {crumb.label}
      </span>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn("flex min-w-0 items-center gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", tone)}
        aria-current={here ? "page" : undefined}
      >
        <span className="truncate" dir="auto">
          {crumb.label}
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        {crumb.options.map((o) => (
          <DropdownMenuItem key={o.key} asChild className={cn(o.key === crumb.current && "font-medium text-foreground")}>
            <Link href={o.href} dir="auto">
              {o.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
