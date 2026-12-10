"use client"

// sessions — one session as a registry row (tile, link layer, actions) and the panel that holds a day's rows.
import Link from "next/link"
import { PencilIcon, PlayIcon, Trash2Icon, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { RepoIcon } from "../chat/repo-logo"
import { isSeatRow } from "../chat/seat-thread-pure"
import { iconButton } from "../plugins/card"
import { COPY, pill, type Copy } from "./config"
import { MoveToBlock } from "./move"
import type { BlockNames } from "./resume-pure"
import type { Session } from "./types"

/** The 40px tile: a lucide mark, with the repo icon at its bottom-end corner when there is one. */
export function Tile({ icon: Icon, repo }: { icon: LucideIcon; repo?: string | null }) {
  return (
    <span className="bg-muted text-foreground relative flex size-10 shrink-0 items-center justify-center rounded-xl">
      <Icon className="size-5" aria-hidden />
      {repo && (
        <span className="ring-background bg-background absolute -bottom-1 -end-1 flex size-[18px] items-center justify-center overflow-hidden rounded ring-2">
          <RepoIcon className="size-[14px]" />
        </span>
      )}
    </span>
  )
}

/** One session as a registry row (after MachineCard): tile, the link layer, then the actions above it. */
export function Row({
  icon, repo, title, href, meta, chip, actions, status, editor,
}: {
  icon: LucideIcon
  repo?: string | null
  title: React.ReactNode
  href: string
  meta: React.ReactNode
  chip?: string
  actions?: React.ReactNode
  /** Replaces the actions while a resume-all run reports on this row. */
  status?: React.ReactNode
  /** The inline rename input: replaces the link layer while the title is being edited. */
  editor?: React.ReactNode
}) {
  return (
    <li className="group hover:bg-muted/50 relative flex min-w-0 items-center gap-4 px-4 py-3.5 transition-colors">
      <Tile icon={icon} repo={repo} />
      {(() => {
        const lines = (
          <>
            {editor ?? <span dir="auto" className="truncate font-medium">{title}</span>}
            <span className="text-muted-foreground flex min-w-0 items-center gap-2 truncate text-sm">
              <span className="truncate">{meta}</span>
              {chip && <bdi dir="ltr" className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs">{chip}</bdi>}
            </span>
          </>
        )
        return editor ? (
          <div className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">{lines}</div>
        ) : (
          <Link
            href={href}
            className="flex min-w-0 flex-1 flex-col gap-0.5 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {lines}
          </Link>
        )
      })()}
      {status ?? actions}
    </li>
  )
}

export const Panel = ({ children }: { children: React.ReactNode }) => (
  <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">{children}</ul>
)

interface RowActionsProps {
  s: Session
  href: string
  name: string
  t: (k: Copy) => string
  isAr: boolean
  confirm: string | null
  setConfirm: (id: string | null) => void
  remove: (id: string) => Promise<void>
  startRename: (s: Session) => void
  names: BlockNames
  current: string | null
  onMove: (block: string | null) => Promise<void>
}

/** A session row's buttons: resume, move to a block, rename, delete (which asks first). */
export function RowActions({ s, href, name, t, isAr, confirm, setConfirm, remove, startRename, names, current, onMove }: RowActionsProps) {
  // A seat conversation is kept by the seat: it can be opened again, not renamed, moved or deleted here.
  if (isSeatRow(s.id))
    return (
      <span className="relative z-10 flex shrink-0 items-center gap-1">
        <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={iconButton}>
          <PlayIcon className="size-4 rtl:rotate-180" aria-hidden />
        </Link>
      </span>
    )
  if (confirm === s.id)
    return (
      <span className="relative z-10 flex shrink-0 items-center gap-2">
        <span className="text-sm">{t(COPY.sure)}</span>
        <button type="button" onClick={() => void remove(s.id)} className={cn(pill, "bg-destructive text-background")}>{t(COPY.yes)}</button>
        <button type="button" onClick={() => setConfirm(null)} className={cn(pill, "bg-muted")}>{t(COPY.no)}</button>
      </span>
    )
  return (
    <span className="relative z-10 flex shrink-0 items-center gap-1">
      <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={iconButton}>
        <PlayIcon className="size-4 rtl:rotate-180" aria-hidden />
      </Link>
      {s.repo && (names[s.repo]?.length ?? 0) > 0 && (
        <MoveToBlock isAr={isAr} name={name} current={current} blocks={names[s.repo] ?? []} onMove={onMove} />
      )}
      <button type="button" onClick={() => startRename(s)} aria-label={`${t(COPY.rename)}: ${name}`} title={t(COPY.rename)} className={iconButton}>
        <PencilIcon className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={() => setConfirm(s.id)} aria-label={`${t(COPY.remove)}: ${name}`} title={t(COPY.remove)} className={iconButton}>
        <Trash2Icon className="size-4" aria-hidden />
      </button>
    </span>
  )
}

/** The inline rename input: Enter saves, Esc cancels, leaving the field saves. */
export function RenameField({ name, draft, t, onDraft, onFinish }: { name: string; draft: string; t: (k: Copy) => string; onDraft: (value: string) => void; onFinish: (save: boolean) => void | Promise<void> }) {
  return (
                  <input
                    autoFocus
                    dir="auto"
                    maxLength={120}
                    value={draft}
                    aria-label={`${t(COPY.rename)}: ${name}`}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => onDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void onFinish(true)
                      else if (e.key === "Escape") void onFinish(false)
                    }}
                    onBlur={() => void onFinish(true)}
                    className="border-border focus:border-foreground/40 bg-background w-full min-w-0 rounded-md border px-2 py-0.5 font-medium outline-none"
                  />
  )
}
