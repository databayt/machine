"use client"

// The list's header: the folder's name and count, the unread filter, and the
// mailbox and repo pills (the home composer's select).
import { ListFilter, MailIcon, MessageCircleQuestion, PanelLeft, SquarePen } from "lucide-react"

import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { MenuSelect } from "../chat/department-select"
import { RepoIcon } from "../chat/repo-logo"
import { repoLabel } from "../chat/repos"
import { copy as menuCopy } from "../menu/config"
import { copy } from "./config"
import type { MailContext } from "./list"
import { boxName, boxOf } from "./route"
import { glass, LIST_HEAD, LIST_TOP } from "./styles"

export function ListHeader({
  lang,
  title,
  countText,
  unreadOnly,
  onUnreadOnly,
  needs,
  onNeeds,
  box,
  boxes,
  onBox,
  mail,
  repo,
  onRepo,
  onToggleBoxes,
  onCompose,
}: {
  lang: Locale
  title: string
  countText: string | null
  unreadOnly: boolean
  onUnreadOnly: () => void
  /** The "Needs an answer" filter: absent where the triage has nothing to say (no file, or not the inbox). */
  needs?: { on: boolean; count: number }
  onNeeds: () => void
  /** The mailbox pill's value: a `box` id (`hi`), or null for All. */
  box: string | null
  /** The addresses the pill offers. */
  boxes: string[]
  onBox: (box: string | null) => void
  mail: MailContext | null
  /** The repo pill's value: a repo name, or null for All. */
  repo: string | null
  onRepo: (repo: string | null) => void
  onToggleBoxes: () => void
  onCompose: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  return (
  <header className={cn(LIST_HEAD, glass, "sticky top-0 z-10")}>
    <div className={LIST_TOP}>
      <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.showMailboxes)} title={t(copy.mailboxes)} onClick={onToggleBoxes}>
        <PanelLeft className="rtl:-scale-x-100" />
      </Button>
      <div className="min-w-0 flex-1 px-1 pt-1.5">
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
        onClick={onUnreadOnly}
      >
        <ListFilter />
      </Button>
      {needs && (
        <Button
          type="button"
          size="sm"
          variant={needs.on ? "secondary" : "ghost"}
          aria-pressed={needs.on}
          aria-label={t(copy.needsAnswerOnly)}
          title={t(copy.needsAnswerOnly)}
          onClick={onNeeds}
          className="gap-1 px-2"
        >
          <MessageCircleQuestion aria-hidden />
          <span className="text-xs">{needs.count}</span>
        </Button>
      )}
      <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.newMessage)} title={t(copy.newMessage)} onClick={onCompose} className="lg:hidden">
        <SquarePen />
      </Button>
    </div>
    <div className="text-foreground/80 -mx-1 flex min-w-0 items-center gap-1 text-sm">
      <MenuSelect
        isAr={isAr}
        label={t(copy.mailbox)}
        icon={<MailIcon className="size-4 shrink-0" aria-hidden />}
        allIcon={<MailIcon className="size-4 shrink-0" aria-hidden />}
        options={boxes.map((a) => ({
          key: boxOf(a),
          label: boxName(a),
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
          value={repo}
          onChange={onRepo}
          allLabel={t(copy.all)}
        />
      )}
    </div>
  </header>
  )
}
