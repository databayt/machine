"use client"

// social — one row of the queue manager (Registry pattern: px-4 py-3.5, hairlines between rows). A grip at the start drags the row
// to a new place (the posts keep the dates and take them in the new order); the words (two lines) open the post; under them the
// date — press it to set the date and time right here — and the state when paused or failed; the thumbnail; and a "…" with the
// controls, one word each: Edit, Pause or Resume, Time, Ad, Delete.
import { useState } from "react"
import { EllipsisIcon, GripVerticalIcon, XIcon } from "lucide-react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { tr } from "@/components/chat/config"
import { cn } from "@/lib/utils"

import { Pill } from "../support/parts"
import { adChipDim, adChipLabel, adChipShown } from "./ads-pure"
import { copy } from "./config"
import { Chip } from "./parts"
import { excerpt, isVideoUrl, plannedLocal, whenText } from "./pure"
import { canEditText, stateTone } from "./queue-pure"
import type { QueueItem } from "./types"
import type { Intent } from "./use-post-dialog"

export type RowHands = {
  open: (item: QueueItem, intent?: Intent) => void
  pause: (item: QueueItem) => void
  resume: (item: QueueItem) => void
  setTime: (item: QueueItem, local: string) => Promise<void>
}

const movable = (x: QueueItem) => !x.locked && (x.state === "waiting" || x.state === "scheduled" || x.state === "paused")

export function QueueRow({ item, isAr, hands, busy, dragging, over, grip, rowRef }: { rowRef: (el: HTMLLIElement | null) => void; item: QueueItem; isAr: boolean; hands: RowHands; busy: boolean; dragging: boolean; over: boolean; grip: React.HTMLAttributes<HTMLButtonElement> }) {
  const t = tr(isAr)
  const first = item.mediaUrls[0]
  const [timing, setTiming] = useState(false)
  const [when, setWhen] = useState(() => plannedLocal(item.when))
  const adOk = item.adEligible || !!item.ad
  const word = (key: string, w: Parameters<typeof t>[0], on: () => void, danger?: boolean) => (
    <DropdownMenuItem key={key} disabled={busy} onSelect={on} className={danger ? "text-destructive" : undefined}>
      {t(w)}
    </DropdownMenuItem>
  )
  const startTime = () => (setWhen(plannedLocal(item.when)), setTiming(true))
  const menu: React.ReactNode[] = []
  if (!item.locked && item.state !== "sending") {
    if (canEditText(item)) menu.push(word("edit", copy.mEdit, () => hands.open(item, "edit")))
    if (item.state === "scheduled") menu.push(word("pause", copy.mPause, () => hands.pause(item)))
    if (item.state === "paused") menu.push(word("res", copy.mResume, () => hands.resume(item)))
    if (movable(item)) menu.push(word("time", copy.mTime, startTime))
    if (adOk && item.state !== "waiting" && item.state !== "failed") menu.push(word("ad", copy.mAd, () => hands.open(item, "ad")))
    if (item.state !== "published") {
      if (menu.length) menu.push(<DropdownMenuSeparator key="sep" />)
      menu.push(word("del", copy.deletePost, () => hands.open(item, item.state === "waiting" ? "reject" : "remove"), true))
    }
  }
  return (
    <li ref={rowRef} className={cn("hover:bg-muted/50 flex items-start gap-3 px-4 py-3.5 transition-colors", item.state === "paused" && "opacity-60", dragging && "opacity-40", over && "bg-muted")}>
      <button type="button" aria-label={t(copy.dragRow)} title={t(copy.dragRow)} disabled={!movable(item)} {...grip} className="text-muted-foreground/60 hover:text-foreground -ms-2 mt-0.5 grid size-6 shrink-0 cursor-grab touch-none place-items-center rounded active:cursor-grabbing disabled:invisible">
        <GripVerticalIcon className="size-4" aria-hidden />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <button type="button" onClick={() => hands.open(item)} className="cursor-pointer text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
          <span dir="auto" className="line-clamp-2 block text-sm leading-snug">
            {excerpt(item.text, 200)}
          </span>
        </button>
        {timing ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Input type="datetime-local" dir="ltr" value={when} aria-label={t(copy.timeLabel)} onChange={(e) => setWhen(e.target.value)} className="h-7 w-auto text-xs" />
            <Pill variant="default" disabled={busy || !when} onClick={() => void hands.setTime(item, when).then(() => setTiming(false))}>
              {t(copy.mSave)}
            </Pill>
            <button type="button" aria-label={t(copy.cancel)} onClick={() => setTiming(false)} className="text-muted-foreground hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-full">
              <XIcon className="size-3.5" aria-hidden />
            </button>
          </div>
        ) : (
          <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
            <button type="button" disabled={!movable(item)} onClick={startTime} title={t(copy.mTime)} className="hover:text-foreground cursor-pointer tabular-nums hover:underline disabled:cursor-default disabled:no-underline">
              {item.when ? whenText(item.when, isAr) : t(copy.noDate)}
            </button>
            {adChipShown(item.ad) ? (
              <span className={cn(adChipDim(item.ad) && "opacity-50")}>
                <Chip tone="run">{adChipLabel(item.ad)}</Chip>
              </span>
            ) : null}
            {item.state === "paused" || item.state === "failed" ? <Chip tone={item.state === "paused" ? "run" : stateTone(item.state)}>{t(copy.postStates[item.state])}</Chip> : null}
          </div>
        )}
      </div>
      <button type="button" tabIndex={-1} aria-hidden onClick={() => hands.open(item)} className="bg-muted/60 grid size-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg">
        {first ? isVideoUrl(first) ? <BlurVideo url={first} controls={false} muted className="pointer-events-none size-full object-cover" /> : <BlurImg url={first} className="pointer-events-none size-full object-cover" /> : null}
      </button>
      {menu.length ? (
        <DropdownMenu dir={isAr ? "rtl" : "ltr"}>
          <DropdownMenuTrigger aria-label={t(copy.more)} className="text-muted-foreground hover:text-foreground hover:bg-muted -me-2 grid size-7 shrink-0 cursor-pointer place-items-center rounded-full outline-none">
            <EllipsisIcon className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-36">
            {menu}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="-me-2 size-7 shrink-0" aria-hidden />
      )}
    </li>
  )
}
