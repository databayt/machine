"use client"

// The office frame, laid out like Apple Mail and Apple Notes: the mailbox column (the six folders and the
// Office: Calendar, Contacts, Notes, Meetings, today's events) stays fixed on the start side, and the page
// beside it draws its own list column and content — or, for Calendar and Meetings, one wide content area.
// The column sits on the app's grey; everything beside it is white. Full screen lifts the whole frame over
// the app's own sidebar and menu button (lg and up; Esc leaves). Below `lg` one pane shows at a time.
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { copy } from "../messages/config"
import { Mailboxes, useMailboxes } from "../messages/mailboxes"
import { BOX_KEY, remember, remembered } from "../messages/remember"
import { onlyMailbox, pickedMailbox } from "../messages/route"
import { COL } from "../messages/styles"
import { onNewMail } from "../messages/unread"
import { useAccounts, useEscLeavesFull } from "../messages/use-page"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { type MailView, type Office, OfficeContext } from "./state"

/** The office screen the address names: messages, notes, calendar, contacts or meeting. */
export function officeScreen(pathname: string, lang: string): string {
  return pathname.replace(/\/+$/, "").slice(`/${lang}/`.length).split("/")[0] ?? ""
}

export function OfficeShell({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const screen = officeScreen(usePathname() ?? "", lang)
  const { accounts, accountsError, loadAccounts } = useAccounts(inApp)
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick((n) => n + 1), [])
  const { folders, counts } = useMailboxes(accounts, tick)
  const [box, setBoxState] = useState(() => remembered(BOX_KEY))
  const [mailView, setMailView] = useState<MailView | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileBoxes, setMobileBoxes] = useState(false)
  const [full, setFull] = useState(false)
  const connectedList = useMemo(() => (accounts ?? []).filter((a) => a.connected).map((a) => a.address), [accounts])

  useEscLeavesFull(full, () => setFull(false))
  // New mail in any mailbox: lists and counts ask again.
  useEffect(() => onNewMail(bump), [bump])
  // Another screen: the column steps aside below `lg`.
  useEffect(() => setMobileBoxes(false), [screen])

  const setBox = useCallback((next: string) => {
    setBoxState(next)
    remember(BOX_KEY, next)
  }, [])

  const office: Office = {
    inApp,
    accounts,
    accountsError,
    loadAccounts,
    connectedList,
    folders,
    counts,
    tick,
    bump,
    box,
    setBox,
    setMailView,
    toggleBoxes: () => {
      setCollapsed((c) => !c)
      setMobileBoxes(true)
    },
    mobileBoxes,
    setMobileBoxes,
    full,
    setFull,
  }

  if (inApp === false)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  // Off the mail screens the sums follow the pill alone and no folder is open.
  const picked = mailView ? mailView.picked : pickedMailbox(box, accounts ? connectedList : null)
  return (
    <OfficeContext.Provider value={office}>
      <PageShell fill title={t(copy.title)}>
        {/* Full screen is the same box turned `fixed` (never another tree), so nothing remounts. Menus and popovers portal to body at z-50, under the app's menu button (z-60), so while it is on their wrappers rise above this layer. */}
        {full && <style>{"[data-radix-popper-content-wrapper]{z-index:110 !important}"}</style>}
        <div className={cn("border-border/60 flex min-h-0 flex-1 overflow-hidden lg:border-t", full && "bg-background lg:fixed lg:inset-0 lg:z-[100] lg:border-t-0 lg:pt-[env(safe-area-inset-top)]")}>
          <aside className={cn("bg-muted/40 border-border/60 min-h-0 w-full shrink-0 flex-col border-e", COL.side, mobileBoxes ? "flex" : "hidden", collapsed ? "lg:hidden" : "lg:flex")}>
            <Mailboxes
              lang={lang}
              accounts={accounts}
              folders={onlyMailbox(folders, picked)}
              counts={onlyMailbox(counts, picked)}
              current={mailView?.current ?? null}
              screen={screen}
              onBack={() => setMobileBoxes(false)}
            />
          </aside>
          <div className={cn("bg-background min-h-0 min-w-0 flex-1", mobileBoxes ? "hidden lg:flex" : "flex")}>{children}</div>
        </div>
      </PageShell>
    </OfficeContext.Provider>
  )
}
