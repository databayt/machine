"use client"

// social — one row of the queue manager (px-0 py-3.5, hairlines between rows). No icons of its own: click and
// hold anywhere on the row to drag it to a new place (the posts keep the dates and take them in the new order); a click opens the
// post (its "…" holds the controls); a video post's ad is added and switched here (queue-row-ad.tsx); the date under the words sets the date and time right here; the state shows when paused or
// failed; the thumbnail sits on the right (the end of an English list, the start of an Arabic one, beside its words), and a post with no media has none (no empty box).
import { useState } from "react"
import { XIcon } from "lucide-react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { Input } from "@/components/ui/input"
import { tr } from "@/components/chat/config"
import { cn } from "@/lib/utils"

import { Pill } from "../support/parts"
import { copy } from "./config"
import { Chip } from "./parts"
import { excerpt, isVideoUrl, plannedLocal } from "./pure"
import { stateTone } from "./queue-pure"
import { RowAd, RowAdAdd, useRowAd } from "./queue-row-ad"
import type { QueueItem } from "./types"
import type { Intent } from "./use-post-dialog"

export type RowHands = {
  open: (item: QueueItem, intent?: Intent) => void
  setTime: (item: QueueItem, local: string) => Promise<void>
  /** Reads the queue again after a change to a post's ad. */
  reload: () => Promise<void>
}

export const movable = (x: QueueItem) => !x.locked && (x.state === "waiting" || x.state === "scheduled" || x.state === "paused")

export function QueueRow({ item, isAr, hands, busy, dragging, over, grip, rowRef, rtl }: { /** The list reads right to left: the thumbnail stays on the right, beside where the words begin. */ rtl?: boolean; rowRef: (el: HTMLLIElement | null) => void; item: QueueItem; isAr: boolean; hands: RowHands; busy: boolean; dragging: boolean; over: boolean; grip: React.HTMLAttributes<HTMLLIElement> }) {
  const t = tr(isAr)
  const first = item.mediaUrls[0]
  const [timing, setTiming] = useState(false)
  const [when, setWhen] = useState(() => plannedLocal(item.when))
  const ad = useRowAd(item, hands.reload)
  const startTime = () => (setWhen(plannedLocal(item.when)), setTiming(true))
  return (
    <li ref={rowRef} {...grip} className={cn("hover:bg-muted/50 flex items-start gap-3 px-0 py-3.5 transition-colors select-none", movable(item) && "touch-none", item.state === "paused" && "opacity-60", dragging && "opacity-40", over && "bg-muted")}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <button type="button" onClick={() => hands.open(item)} className="cursor-pointer text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
          <span dir="auto" className="line-clamp-2 block text-sm leading-snug">
            {excerpt(item.text, 200)}
          </span>
        </button>
        {timing ? (
          <div data-no-drag className="flex flex-wrap items-center gap-1.5">
            <Input type="datetime-local" dir="ltr" value={when} aria-label={t(copy.timeLabel)} onChange={(e) => setWhen(e.target.value)} className="h-7 w-auto text-xs" />
            <Pill variant="default" disabled={busy || !when} onClick={() => void hands.setTime(item, when).then(() => setTiming(false))}>
              {t(copy.mSave)}
            </Pill>
            <button type="button" aria-label={t(copy.cancel)} onClick={() => setTiming(false)} className="text-muted-foreground hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-full">
              <XIcon className="size-3.5" aria-hidden />
            </button>
          </div>
        ) : (
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
            <button type="button" disabled={!movable(item)} onClick={startTime} title={t(copy.mTime)} className="hover:text-foreground cursor-pointer tabular-nums hover:underline disabled:cursor-default disabled:no-underline">
              {item.when ? new Date(item.when).toLocaleDateString(isAr ? "ar" : "en", { day: "numeric", month: "short" }) : t(copy.noDate)}
            </button>
            <RowAd a={ad} isAr={isAr} />
            {item.state === "paused" || item.state === "failed" ? <Chip tone={item.state === "paused" ? "run" : stateTone(item.state)}>{t(copy.postStates[item.state])}</Chip> : null}
          </div>
        )}
        <RowAdAdd a={ad} isAr={isAr} />
      </div>
      {first ? (
        <button type="button" tabIndex={-1} aria-hidden onClick={() => hands.open(item)} className={cn("bg-muted/60 relative grid size-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg", rtl && "order-first")}>
          {isVideoUrl(first) ? <BlurVideo url={first} controls={false} muted className="pointer-events-none size-full object-cover" /> : <BlurImg url={first} className="pointer-events-none size-full object-cover" />}
        </button>
      ) : null}
    </li>
  )
}
