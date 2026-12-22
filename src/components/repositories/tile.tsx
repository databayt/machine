"use client"

import { ArrowUpRightIcon, CheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { FolderIcon } from "../root/icons"

/** One row the page shows: an org repo or a reference, already resolved for the page's language. */
export interface RepoItem {
  /** The selection key: `databayt/hogwarts`, `owner/name`. */
  key: string
  /** `owner/` shown muted before the name (references only). */
  owner?: string
  name: string
  /** The one-line description or note. */
  line: string
  url: string
  private: boolean
  /** Not on this computer: the dimmed folder. */
  dimmed: boolean
  /** A product: no repo, so a click opens `url` and nothing is picked. */
  link?: boolean
}

/**
 * `Tile`'s layout (root/tile.tsx) as a button: clicking selects, not navigates. Selected is a faint
 * wash and ring around the whole tile plus a check on the icon's corner.
 */
export function RepoTile({ item, on, onToggle }: { item: RepoItem; on: boolean; onToggle: () => void }) {
  return (
    <li
      className={cn(
        "group relative flex w-16 flex-col items-center py-2",
        // Flush, as Root: the tile is exactly the icon and pulls back the artwork's own 10/256 inset.
        "group-data-flush/grid:-ms-0.5 group-data-flush/grid:w-14 sm:group-data-flush/grid:w-16",
      )}
    >
      <button
        type="button"
        aria-pressed={item.link ? undefined : on}
        role={item.link ? "link" : undefined}
        onClick={onToggle}
        className={cn(
          "flex w-full min-w-0 flex-col items-center gap-1.5 rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-foreground/30",
          on && "bg-foreground/5 ring-1 ring-foreground/20",
        )}
      >
        <span className="relative">
          <FolderIcon dimmed={item.dimmed} />
          {on && (
            <span className="absolute -top-0.5 -end-0.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background ring-2 ring-background">
              <CheckIcon className="size-3" strokeWidth={3} aria-hidden />
            </span>
          )}
        </span>
        {/* The name on one line and the owner under it (references), each cut with an ellipsis: an
            `owner/name` broken mid-word across two lines read as noise. The full key is the title. */}
        <span dir="ltr" title={item.line ? `${item.link ? item.name : item.key}: ${item.line}` : item.key} className="flex w-full flex-col items-center leading-tight">
          <span className="w-full truncate text-center text-xs font-medium">{item.name}</span>
          {item.owner && (
            <span className="text-muted-foreground w-full truncate text-center text-[11px]">{item.owner.replace(/\/$/, "")}</span>
          )}
        </span>
      </button>
    </li>
  )
}

/** A list row: the small folder, the name, the one-line description, a Private badge, a check when picked. */
export function RepoRowItem({
  item,
  on,
  onToggle,
  privateLabel,
}: {
  item: RepoItem
  on: boolean
  onToggle: () => void
  privateLabel: string
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={item.link ? undefined : on}
        role={item.link ? "link" : undefined}
        onClick={onToggle}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-start outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-foreground/30",
          on && "bg-foreground/5",
        )}
      >
        <FolderIcon dimmed={item.dimmed} className="size-9 sm:size-9" />
        <span dir="ltr" className="shrink-0 text-sm font-medium">
          {item.owner && <span className="text-muted-foreground font-normal">{item.owner}</span>}
          {item.name}
        </span>
        {item.private && (
          <span className="text-muted-foreground shrink-0 rounded-full border border-foreground/15 px-2 py-px text-[11px] leading-4">
            {privateLabel}
          </span>
        )}
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm" dir="auto">
          {item.line}
        </span>
        {item.link ? (
          <ArrowUpRightIcon className="text-muted-foreground size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
        ) : (
          <CheckIcon className={cn("size-4 shrink-0", on ? "opacity-100" : "opacity-0")} aria-hidden />
        )}
      </button>
    </li>
  )
}
