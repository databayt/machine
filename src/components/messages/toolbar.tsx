"use client"

// The reader's toolbar, Apple Mail's: compose · reply / reply all / forward · archive / trash / junk ·
// move to · mark unread · note · the search field · full screen at the very end (`lg` and up). A button with no handler is disabled (no
// message open); only what the mail plugin supports is here (no flag).
import { Archive, ChevronLeft, FolderInput, MailOpen, Maximize2, Minimize2, NotebookPen, Reply, ReplyAll, Search, ShieldX, SquarePen, Forward, Trash2, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

import { tr } from "../chat/config"
import { copy, type Text } from "./config"
import { BAR, glass } from "./styles"
import type { FolderRole } from "./types"

export interface SearchProps {
  typed: string
  active: boolean
  onTyped: (v: string) => void
  onSubmit: () => void
  onClear: () => void
}

/** The mail panes filling the app window: on or off, and the switch. */
export interface FullProps {
  on: boolean
  onToggle: () => void
}

/** What the open message allows; each handler is absent when the action does not apply to it. */
export interface MessageActions {
  busy: boolean
  onReply?: () => void
  onReplyAll?: () => void
  onForward?: () => void
  onArchive?: () => void
  onTrash?: () => void
  onJunk?: () => void
  /** Inside Trash the bin button deletes for good. */
  onDeleteForever?: () => void
  /** The folders the message can move to (a role each, by `mailMove`). */
  moves: { role: FolderRole; label: Text }[]
  onMove: (role: FolderRole) => void
  onMarkUnread?: () => void
  onNote?: () => void
}

export function SearchField({ s, isAr, className }: { s: SearchProps; isAr: boolean; className?: string }) {
  const t = tr(isAr)
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        s.onSubmit()
      }}
      className={`relative ${className ?? ""}`}
    >
      <Search aria-hidden className="text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2" />
      <input
        value={s.typed}
        onChange={(e) => s.onTyped(e.target.value)}
        dir="auto"
        autoComplete="off"
        spellCheck={false}
        placeholder={t(copy.searchShort)}
        title={t(copy.search)}
        aria-label={t(copy.search)}
        className="dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-md border bg-transparent ps-8 pe-8 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
      />
      {(s.typed || s.active) && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t(copy.clearSearch)}
          title={t(copy.clearSearch)}
          onClick={s.onClear}
          className="absolute end-0 top-1/2 size-7 -translate-y-1/2 rounded-md"
        >
          <X />
        </Button>
      )}
    </form>
  )
}

function Tool({ label, onClick, disabled, children }: { label: string; onClick?: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Button type="button" size="icon-sm" variant="ghost" aria-label={label} title={label} disabled={disabled || !onClick} onClick={onClick}>
      {children}
    </Button>
  )
}

const Sep = () => <span aria-hidden className="bg-border mx-1.5 h-5 w-px shrink-0" />

export function Toolbar({
  isAr,
  onBack,
  onCompose,
  search,
  actions,
  full,
}: {
  isAr: boolean
  /** Below `lg` the reader is the whole screen: the chevron returns to the list. */
  onBack?: () => void
  onCompose: () => void
  search: SearchProps
  actions?: MessageActions
  full: FullProps
}) {
  const t = tr(isAr)
  const a = actions
  const off = !a || a.busy
  return (
    <div className={cn(BAR.cls, glass, "sticky top-0 z-10 box-border overflow-hidden")}>
      {onBack && (
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.back)} title={t(copy.back)} onClick={onBack} className="lg:hidden">
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
      )}
      <Tool label={t(copy.newMessage)} onClick={onCompose}>
        <SquarePen />
      </Tool>
      <Sep />
      <Tool label={t(copy.reply)} onClick={a?.onReply} disabled={off}>
        <Reply className="rtl:-scale-x-100" />
      </Tool>
      <Tool label={t(copy.replyAll)} onClick={a?.onReplyAll} disabled={off}>
        <ReplyAll className="rtl:-scale-x-100" />
      </Tool>
      <Tool label={t(copy.forward)} onClick={a?.onForward} disabled={off}>
        <Forward className="rtl:-scale-x-100" />
      </Tool>
      <Sep />
      <Tool label={t(copy.moveArchive)} onClick={a?.onArchive} disabled={off}>
        <Archive />
      </Tool>
      {a?.onDeleteForever ? (
        <Tool label={t(copy.deleteForever)} onClick={a.onDeleteForever} disabled={off}>
          <Trash2 className="text-destructive" />
        </Tool>
      ) : (
        <Tool label={t(copy.moveTrash)} onClick={a?.onTrash} disabled={off}>
          <Trash2 />
        </Tool>
      )}
      <Tool label={t(copy.moveJunk)} onClick={a?.onJunk} disabled={off}>
        <ShieldX />
      </Tool>
      <Sep />
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={off || a.moves.length === 0}>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.moveTo)} title={t(copy.moveTo)} disabled={off || a.moves.length === 0}>
            <FolderInput />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {a?.moves.map((m) => (
            <DropdownMenuItem key={m.role} onSelect={() => a.onMove(m.role)}>
              {t(m.label)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Tool label={t(copy.markUnread)} onClick={a?.onMarkUnread} disabled={off}>
        <MailOpen />
      </Tool>
      <Tool label={t(copy.newNote)} onClick={a?.onNote} disabled={off}>
        <NotebookPen />
      </Tool>
      <SearchField s={search} isAr={isAr} className="ms-auto hidden max-w-56 min-w-0 flex-1 2xl:block" />
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={t(full.on ? copy.exitFullScreen : copy.fullScreen)}
        title={t(full.on ? copy.exitFullScreen : copy.fullScreen)}
        aria-pressed={full.on}
        onClick={full.onToggle}
        className="ms-auto hidden lg:inline-flex 2xl:ms-1"
      >
        {full.on ? <Minimize2 /> : <Maximize2 />}
      </Button>
    </div>
  )
}
