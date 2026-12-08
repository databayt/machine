"use client"

import Link from "next/link"

import { cn } from "@/lib/utils"
import { Switch } from "@/components/ui/switch"

import { DocIcon, FolderIcon } from "./icons"
import type { Entry } from "./types"

/** Folders on disk (a skill, a department) draw as a folder; the rest as a document. */
export function EntryIcon({ entry }: { entry: Pick<Entry, "dir" | "state"> }) {
  const p = {
    dimmed: entry.state === "available",
    off: entry.state === "disabled",
    personal: entry.state === "personal",
    update: entry.state === "outdated",
  }
  if (entry.dir === "skills" || entry.dir === "departments") return <FolderIcon {...p} />
  return <DocIcon glyph={entry.dir === "hooks" ? "sh" : "md"} {...p} />
}

export const isOn = (s: Entry["state"]) => s === "installed" || s === "outdated" || s === "personal"

/**
 * An icon with its name under it. The whole tile is the link target (`after:` stretches it); the
 * optional switch sits above that layer, so neither swallows the other.
 */
export function Tile({
  href,
  onClick,
  natural,
  icon,
  name,
  sub,
  toggle,
  className,
}: {
  href?: string
  /** Instead of `href`: the tile is a button (a page that opens in place). */
  onClick?: () => void
  /** The name is a title in the reader's language, not a file name: it follows the page's direction and wraps at words. */
  natural?: boolean
  icon: React.ReactNode
  name: string
  sub?: string
  toggle?: { on: boolean; busy: boolean; label: string; onChange: (on: boolean) => void }
  className?: string
}) {
  const face = "flex flex-col items-center gap-1.5 outline-none after:absolute after:-inset-x-4 after:inset-y-0 after:-z-10"
  const body = (
    <>
      {icon}
      <span
        dir={natural ? undefined : "ltr"}
        className={cn(
          "-mx-4 line-clamp-2 w-24 text-center text-xs leading-tight font-medium group-data-flush/grid:mx-0 group-data-flush/grid:w-full",
          natural ? "text-balance" : "break-all",
        )}
      >
        {name}
      </span>
      {sub && <span className="text-muted-foreground -mt-1 text-[11px] leading-none">{sub}</span>}
    </>
  )
  return (
    <li
      className={cn(
        "group relative flex w-16 flex-col items-center gap-1.5 py-2",
        // Flush (Root): the tile is exactly the icon (56px, 64px from sm) and pulls back the artwork's own 10/256 inset.
        "group-data-flush/grid:-ms-0.5 group-data-flush/grid:w-14 sm:group-data-flush/grid:w-16",
        className,
      )}
    >
      {/* No side padding: the tile is exactly the icon's width, so the first icon lines up with Back. The
          label reaches past it on both sides (no hover wash: selection is the only highlight). */}
      {onClick ? (
        <button type="button" onClick={onClick} className={face}>
          {body}
        </button>
      ) : (
        <Link href={href ?? "#"} className={face}>
          {body}
        </Link>
      )}
      {toggle && (
        <span className="relative z-10">
          <Switch checked={toggle.on} busy={toggle.busy} aria-label={toggle.label} onCheckedChange={toggle.onChange} />
        </span>
      )}
    </li>
  )
}

export function TileGrid({ flush, children }: { flush?: boolean; children: React.ReactNode }) {
  // gap-x-10: room for the labels that reach 16px past each icon. lg:ps-4: on large screens the page's
  // scroller has no start padding, and it clips (overflow) whatever reaches past its edge, so the first
  // icon's label would be cut; the grid brings its own 16px. `flush` (Root) drops that inset and keeps
  // each label to its icon's width instead, so nothing reaches the clipped edge.
  return (
    <ul
      data-flush={flush || undefined}
      className={cn("group/grid isolate flex flex-wrap content-start gap-x-10 gap-y-3", !flush && "lg:ps-4")}
    >
      {children}
    </ul>
  )
}
