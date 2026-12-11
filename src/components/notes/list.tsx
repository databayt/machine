"use client"

// notes — column two: the header (sidebar button, title and count, new note) and the notes grouped by
// period, Apple Notes' way. Each row: title, then date and preview, then the folder.
import Link from "next/link"
import { FolderIcon, PanelLeft, SplitIcon, SquarePen } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { glass, LIST_HEAD, LIST_TOP } from "../messages/styles"
import { copy } from "./config"
import { NotesListSkeleton } from "./loading"
import { countText, groupNotes, noteFolder, noteLabel, notesHref, shortDate } from "./pure"
import type { NoteFile } from "./types"

export function NotesListHeader({
  lang,
  count,
  busy,
  onToggleBoxes,
  onNew,
}: {
  lang: Locale
  count: number | null
  busy: boolean
  onToggleBoxes: () => void
  onNew: () => void
}) {
  const t = tr(lang === "ar")
  return (
    <header className={cn(LIST_HEAD, glass)}>
      <div className={LIST_TOP}>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.showMailboxes)} title={t(copy.showMailboxes)} onClick={onToggleBoxes}>
          <PanelLeft className="rtl:-scale-x-100" />
        </Button>
        <div className="min-w-0 flex-1 px-1 pt-1.5">
          <h1 className="truncate text-base leading-tight font-bold" dir="auto">
            {t(copy.title)}
          </h1>
          {count !== null && <p className="text-muted-foreground truncate text-xs">{countText(count, lang)}</p>}
        </div>
        <Button type="button" size="icon-sm" variant="ghost" disabled={busy} aria-label={t(copy.newNote)} title={t(copy.newNote)} onClick={onNew}>
          <SquarePen />
        </Button>
      </div>
    </header>
  )
}

function Row({ lang, note, open }: { lang: Locale; note: NoteFile; open: boolean }) {
  const t = tr(lang === "ar")
  const folder = noteFolder(note.path)
  return (
    <li className="border-border/50 border-b last:border-0">
      <Link
        href={notesHref(lang, note.path)}
        aria-current={open ? "page" : undefined}
        className={cn("focus-visible:ring-ring/50 flex min-w-0 flex-col gap-0.5 rounded-xl px-3 py-2 outline-none focus-visible:ring-[3px]", open ? "bg-muted" : "hover:bg-muted/50")}
      >
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold" dir="auto">
            {noteLabel(note, lang)}
          </span>
          {note.conflict && <SplitIcon className="size-3.5 shrink-0 text-amber-600" strokeWidth={1.75} aria-label={t(copy.conflict)} />}
        </span>
        <span className="flex min-w-0 items-baseline gap-2 text-xs">
          <span className="shrink-0 tabular-nums">{shortDate(note.updatedAt, lang)}</span>
          <span className="text-muted-foreground min-w-0 flex-1 truncate" dir="auto">
            {note.preview}
          </span>
        </span>
        <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
          <FolderIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          <span className="truncate" dir="auto">
            {folder || t(copy.title)}
          </span>
        </span>
      </Link>
    </li>
  )
}

export function NotesList({ lang, notes, path }: { lang: Locale; notes: NoteFile[] | null; path: string | null }) {
  const t = tr(lang === "ar")
  if (notes === null) return <NotesListSkeleton />
  if (notes.length === 0) return <p className="text-muted-foreground px-4 py-6 text-center text-sm">{t(copy.empty)}</p>
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      {groupNotes(notes, new Date(), lang).map((g, i) => (
        <section key={`${g.id}-${i}`}>
          {g.label && <h2 className="px-3 pt-3 pb-1 text-sm font-bold">{g.label}</h2>}
          <ul>
            {g.notes.map((n) => (
              <Row key={n.path} lang={lang} note={n} open={n.path === path} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
