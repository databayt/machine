"use client"

// social — one row of the queue manager: the words (two lines) with the platform, the short date and (paused or failed) the state
// under them, then at the end the small thumbnail and the tick. A click on the words or the picture opens the post's editor; the
// full date and time are the date's title. A paused row is dimmed.
import { CheckIcon } from "lucide-react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { cn } from "@/lib/utils"

import { adChipDim, adChipLabel, adChipShown } from "./ads-pure"
import { Chip } from "./parts"
import { PlatformIcon } from "./platform-icon"
import { excerpt, isVideoUrl, whenText } from "./pure"
import { stateTone } from "./queue-pure"
import type { QueueItem } from "./types"

/** The day only ("Dec 9"); "—" when there is none. */
const dayOnly = (iso: string | null, isAr: boolean): string => {
  const d = new Date(iso ?? "")
  return iso && Number.isFinite(d.getTime()) ? d.toLocaleDateString(isAr ? "ar" : "en", { day: "numeric", month: "short" }) : "—"
}

export function QueueRow({ item, isAr, selected, onToggle, onOpen, stateLabel, label, tickLabel }: { item: QueueItem; isAr: boolean; selected: boolean; onToggle: () => void; onOpen: () => void; stateLabel: string; label: string; tickLabel: string }) {
  const first = item.mediaUrls[0]
  return (
    <li className={cn("hover:bg-muted/50 flex items-center gap-2 rounded-md px-1 py-1.5 transition-colors", item.state === "paused" && "opacity-60")}>
      <button type="button" aria-label={label} onClick={onOpen} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span dir="auto" className="line-clamp-2 text-sm leading-snug">
            {excerpt(item.text, 200)}
          </span>
          <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
            {item.channel ? <PlatformIcon id={item.channel} color className="size-3 shrink-0 text-foreground" /> : null}
            <span title={item.when ? whenText(item.when, isAr) : undefined}>{dayOnly(item.when, isAr)}</span>
            {adChipShown(item.ad) ? (
              <span className={cn(adChipDim(item.ad) && "opacity-50")}>
                <Chip tone="run">{adChipLabel(item.ad)}</Chip>
              </span>
            ) : null}
            {item.state === "paused" || item.state === "failed" ? <Chip tone={item.state === "paused" ? "run" : stateTone(item.state)}>{stateLabel}</Chip> : null}
          </span>
        </span>
        <span className="bg-muted/60 grid size-10 shrink-0 place-items-center overflow-hidden rounded">
          {first ? isVideoUrl(first) ? <BlurVideo url={first} controls={false} muted className="pointer-events-none size-full object-cover" /> : <BlurImg url={first} className="pointer-events-none size-full object-cover" /> : null}
        </span>
      </button>
      <button type="button" role="checkbox" aria-checked={selected} aria-label={tickLabel} onClick={onToggle} className={cn("grid size-5 shrink-0 cursor-pointer place-items-center rounded-full ring-1 transition", selected ? "bg-foreground text-background ring-foreground" : "ring-border")}>
        {selected ? <CheckIcon className="size-3.5" aria-hidden /> : null}
      </button>
    </li>
  )
}
