"use client"

// social — one tile of the queue manager: the post's media at its true ratio (or its first words), its date and time under it. In
// arrange mode it jiggles with a ✕ badge, like an iOS home screen; a ring and a tick say it is selected.
import { CheckIcon, XIcon } from "lucide-react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { cn } from "@/lib/utils"

import { PlatformIcon } from "./platform-icon"
import { useRatio } from "./media-size"
import { excerpt, isVideoUrl, whenText } from "./pure"
import { stateTone } from "./queue-pure"
import type { QueueItem } from "./types"

const DOT = { muted: "bg-muted-foreground", ok: "bg-emerald-500", run: "bg-amber-500", fail: "bg-red-500" } as const

export function QueueTile({ item, isAr, selected, arrange, movable, over, lifted, onToggle, onRemove, onDown, label, removeLabel, tileRef }: { item: QueueItem; isAr: boolean; selected: boolean; arrange: boolean; movable: boolean; /** A drag is over this tile. */ over: boolean; /** This tile is the one being dragged. */ lifted: boolean; onToggle: () => void; onRemove: () => void; onDown: (e: React.PointerEvent) => void; label: string; removeLabel: string; tileRef: (el: HTMLLIElement | null) => void }) {
  const first = item.mediaUrls[0]
  const ratio = useRatio(first)
  return (
    <li ref={tileRef} className={cn("relative flex flex-col gap-1.5", arrange && movable && "kun-jiggle", lifted && "opacity-40")}>
      <button type="button" aria-pressed={selected} aria-label={label} onPointerDown={onDown} onClick={onToggle} style={{ aspectRatio: first ? ratio : 4 / 5 }} className={cn("bg-muted/60 relative block w-full touch-pan-y overflow-hidden rounded-lg text-start ring-2 transition select-none", arrange && movable ? "cursor-grab" : "cursor-pointer", selected ? "ring-foreground" : over ? "ring-foreground/50" : "ring-transparent hover:ring-foreground/20")}>
        {first ? (
          isVideoUrl(first) ? (
            <BlurVideo url={first} controls={false} muted className="pointer-events-none size-full object-cover" />
          ) : (
            <BlurImg url={first} className="pointer-events-none size-full object-cover" />
          )
        ) : (
          <span dir="auto" className="text-muted-foreground line-clamp-6 p-2 text-[11px] leading-snug">
            {excerpt(item.text, 140)}
          </span>
        )}
        {selected ? (
          <span className="bg-foreground text-background absolute start-1.5 top-1.5 grid size-5 place-items-center rounded-full">
            <CheckIcon className="size-3.5" aria-hidden />
          </span>
        ) : null}
      </button>
      {arrange ? (
        <button type="button" aria-label={removeLabel} title={removeLabel} onClick={onRemove} className="bg-background text-foreground absolute -end-1.5 -top-1.5 z-10 grid size-5 cursor-pointer place-items-center rounded-full shadow ring-1 ring-border">
          <XIcon className="size-3" aria-hidden />
        </button>
      ) : null}
      <div className="text-muted-foreground flex items-center gap-1.5 px-0.5 text-[11px]">
        <span className={cn("size-1.5 shrink-0 rounded-full", DOT[stateTone(item.state)])} />
        {item.channel ? <PlatformIcon id={item.channel} color className="size-3.5 shrink-0 text-foreground" /> : null}
        <span className="truncate tabular-nums">{item.when ? whenText(item.when, isAr) : "—"}</span>
      </div>
    </li>
  )
}
