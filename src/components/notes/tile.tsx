"use client"

// notes — one note as a small document tile: its title and date. The notes page, the calendar's event
// and the mail reader all draw their notes with it.
import Link from "next/link"
import { SplitIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { copy } from "./config"
import { noteDate, noteLabel, notesHref } from "./pure"
import type { NoteFile } from "./types"

/** One note as a small tile; also used by the calendar and mail for the notes tied to an event or message. */
export function NoteTile({ lang, note, compact = false }: { lang: Locale; note: NoteFile; compact?: boolean }) {
  const t = tr(lang === "ar")
  return (
    <Link
      href={notesHref(lang, note.path)}
      className={cn(
        "bg-background hover:bg-muted/60 focus-visible:ring-ring/50 flex flex-col justify-between rounded-2xl outline-none transition-colors focus-visible:ring-[3px]",
        compact ? "min-h-14 gap-1 px-3 py-2" : "aspect-[4/5] p-4",
      )}
    >
      <span className={cn("line-clamp-4 font-medium break-words", compact ? "text-sm" : "text-base")} dir="auto">
        {noteLabel(note, lang)}
      </span>
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        {note.conflict && <SplitIcon className="size-3.5 text-amber-600" strokeWidth={1.75} aria-label={t(copy.conflict)} />}
        {noteDate(note.updatedAt, lang)}
      </span>
    </Link>
  )
}
