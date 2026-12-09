// shell — the tool-row pages the sidebar lists under their page (Mathematics, Calendar, Messages): their children
// and the addresses they build. nav.ts re-exports every name, so the old import path keeps working.
import { BOXES as CALENDAR_BOX_LIST, copy as calendarCopy, VIEWS as CALENDAR_VIEW_LIST } from "../calendar/config.ts"
import { MAILBOXES, copy as mailCopy } from "../messages/config.ts"
import { ALL_FOLDERS, allQuery, boxOf, isAllBox, mailQuery } from "../messages/pure.ts"
import { copy as pointsCopy } from "../points/config.ts"
import type { NavNode } from "./nav.ts"

/** Mathematics' children: Points. The sidebar lists them under Mathematics while it is open (Mathematics itself sits in its second column, not in the tree). */
export const MATHEMATICS_CHILDREN: NavNode[] = [{ id: "points", label: pointsCopy.title, href: (l) => `/${l}/mathematics/?view=points` }]

/** The calendar's address: the view, the day and the mailbox it keeps are all optional (`/calendar/?view=week&d=2026-12-20&box=hi`). */
export function calendarHref(lang: string, q: { view?: string; day?: string; box?: string } = {}): string {
  const parts = [q.view && `view=${q.view}`, q.day && `d=${q.day}`, q.box && `box=${q.box}`].filter(Boolean)
  return `/${lang}/calendar/${parts.length ? `?${parts.join("&")}` : ""}`
}

/**
 * Calendar's levels, listed under it while it is open (it is a tool-row page, like Mathematics, not a
 * tree node): the view first (day, week, month), then the mailbox (hi@, sales@) under the open view.
 * Their `href`s name one level only; a caller that wants to keep the other level, or the day, builds
 * the address with `calendarHref`.
 */
export const CALENDAR_VIEWS: NavNode[] = CALENDAR_VIEW_LIST.map((v) => ({ id: v, label: calendarCopy[v], href: (l: string) => calendarHref(l, { view: v }) }))
export const CALENDAR_BOXES: NavNode[] = CALENDAR_BOX_LIST.map((b) => ({ id: b.id, label: calendarCopy[b.id], href: (l: string) => calendarHref(l, { box: b.id }) }))

/** The messages address: `/messages/?box=hi&folder=Archive` (INBOX is the default and left out; no box means the department's own; `all` spans the mailboxes by role). */
export function messagesHref(lang: string, box?: string, folder?: string): string {
  if (isAllBox(box)) return `/${lang}/messages/${allQuery(folder)}`
  const m = MAILBOXES.find((x) => boxOf(x.address) === box)
  return `/${lang}/messages/${m ? mailQuery(m.address, folder ?? "INBOX") : ""}`
}

/** Messages' first level, listed under it while it is open: the six generic folders, each spanning every mailbox (`box=all&folder=<role>`). */
export const MESSAGES_BOXES: NavNode[] = ALL_FOLDERS.map((role) => ({
  id: role,
  label: mailCopy[role],
  href: (l: string) => messagesHref(l, "all", role),
}))
