"use client"

// files — one column of the Finder view (its rows, the empty / loading / error lines) and the row itself.
import { ChevronRightIcon, FileTextIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { DocIcon, FolderIcon } from "../catalog/icons"
import type { Glyph } from "../catalog/icons"

import { copy, tr } from "./config"
import type { FileEntry } from "./actions"

const glyphOf = (name: string): Glyph => {
  if (/\.(md|mdx|markdown)$/i.test(name)) return "md"
  if (/\.(sh|bash|zsh)$/i.test(name)) return "sh"
  if (/\.json[c5]?$/i.test(name)) return "json"
  if (/^\.env/i.test(name)) return "env"
  return "none"
}

/** A row of a column: a file entry, optionally with a translated label shown in its place (the Docs pages). */
export type ColumnEntry = FileEntry & { label?: string }

export function Column({
  className,
  flush,
  entries,
  ghosts = [],
  header,
  loading,
  error,
  selected,
  active,
  isAr,
  onPick,
}: {
  /** Overrides the column's width (w-60). */
  className?: string
  /** The first column: no start padding, so its icons line up under Back (the selection starts at the icon). */
  flush?: boolean
  entries: ColumnEntry[]
  ghosts?: string[]
  header?: React.ReactNode
  loading?: boolean
  error?: string
  selected?: string
  /** The column the selection currently ends in or just left of: its highlight is the strong one. */
  active: boolean
  isAr: boolean
  onPick: (e: ColumnEntry, ghost?: boolean) => void
}) {
  const t = tr(isAr)
  return (
    <div className={cn("border-foreground/10 flex w-60 shrink-0 flex-col overflow-y-auto border-e last:border-e-0", className)}>
      {header && <div className="border-foreground/10 flex flex-col gap-2 border-b p-3">{header}</div>}
      <ul data-flush={flush || undefined} className={cn("group/col flex flex-col gap-px p-1.5", flush && "ps-0")}>
        {entries.map((e) => (
          <Row key={e.name} entry={e} selected={selected === e.name} active={active} onPick={() => onPick(e)} blockedTitle={t(copy.blocked)} />
        ))}
        {ghosts.map((n) => (
          <Row
            key={`ghost:${n}`}
            entry={{ name: n, kind: "dir", size: 0, modified: 0, blocked: false }}
            ghost
            selected={selected === n}
            active={active}
            onPick={() => onPick({ name: n, kind: "dir", size: 0, modified: 0, blocked: false }, true)}
            blockedTitle=""
          />
        ))}
      </ul>
      {loading && <p className="text-muted-foreground px-3 py-2 text-xs">{t(copy.loading)}</p>}
      {error && <p className="text-destructive px-3 py-2 text-xs">{error}</p>}
      {!loading && !error && entries.length === 0 && ghosts.length === 0 && (
        <p className="text-muted-foreground px-3 py-2 text-xs">{t(copy.empty)}</p>
      )}
    </div>
  )
}

function Row({
  entry,
  selected,
  active,
  ghost,
  onPick,
  blockedTitle,
}: {
  entry: ColumnEntry
  selected: boolean
  active: boolean
  ghost?: boolean
  onPick: () => void
  blockedTitle: string
}) {
  const dir = entry.kind === "dir"
  return (
    <li>
      <button
        type="button"
        disabled={entry.blocked}
        title={entry.blocked ? blockedTitle : entry.label}
        aria-current={selected ? "true" : undefined}
        onClick={onPick}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground/30",
          // Flush column: the icon sits on the column edge; -ms-px takes back the folder art's own sub-pixel inset.
          "group-data-flush/col:-ms-px group-data-flush/col:ps-0",
          selected && (active ? "bg-foreground/15" : "bg-foreground/[0.07]"),
          (ghost || entry.blocked) && "opacity-50",
        )}
      >
        {dir ? (
          <FolderIcon className="size-5 sm:size-5" />
        ) : entry.label ? (
          // A Docs page: a line icon in the text's own grey. The white document art disappears on the light page at this size.
          <FileTextIcon className="mx-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        ) : (
          <DocIcon glyph={glyphOf(entry.name)} className="size-5 sm:size-5" />
        )}
        {/* A label is a title in the reader's language; a file name stays left to right. */}
        <span dir={entry.label ? undefined : "ltr"} className="min-w-0 flex-1 truncate text-start">
          {entry.label ?? entry.name}
        </span>
        {dir && <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0 rtl:rotate-180" aria-hidden />}
      </button>
    </li>
  )
}
