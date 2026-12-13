"use client"

// social — one slide of the Queue: the post's words first, taking what width is left, and its media at the end in a frame of its
// own true ratio (so no bars, nothing cropped). A click on the words opens the post.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { adChipDim, adChipLabel, adChipShown } from "./ads-pure"
import { copy } from "./config"
import { Chip, Stamp } from "./parts"
import { useRatio } from "./media-size"
import { PostMedia } from "./post-media"
import { markOf, productOf, whenText } from "./pure"
import { stateTone } from "./queue-pure"
import type { QueueItem, SocialConfig } from "./types"

export function QueueSlide({ item, config, isAr, index, near, active, onOpen }: { item: QueueItem; config: SocialConfig | null; isAr: boolean; index: number; near: boolean; active: boolean; onOpen: () => void }) {
  const t = tr(isAr)
  const product = productOf(config, item.brand)
  const mark = markOf(product)
  const name = mark.name || (product ? (isAr ? product.label.ar : product.label.en) : item.brand)
  const hasMedia = item.mediaUrls.length > 0
  // The frame is as tall as it may be and as wide as the media's ratio makes it (a carousel takes its first piece's); the width is
  // capped so the words keep a column on a narrow panel. The size is known from the cache before the media loads: no shift.
  const ratio = useRatio(item.mediaUrls[0])
  // Width is derived (never clamped against a fixed height), so the box always keeps the media's ratio: at most 16rem tall, 22rem wide.
  const frame = { aspectRatio: ratio, width: `min(${(16 * ratio).toFixed(3)}rem, 22rem)` }
  return (
    <div data-index={index} data-key={item.key} className={cn("grid items-start gap-4", hasMedia ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1")}>
      <div role="button" tabIndex={0} aria-label={t(copy.openPost)} onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())} className="flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl py-2 pe-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
        <div className="flex items-center gap-2">
          {mark.src ? (
            // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
            <img src={mark.src} alt="" className={cn("size-8 shrink-0 rounded-full", mark.invert ? "bg-muted object-contain p-1 dark:invert" : "object-cover")} />
          ) : (
            <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-sm">{[...name][0]}</span>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <span dir="auto" className="truncate text-sm font-medium">
              {name}
            </span>
            <span className="text-muted-foreground text-xs">
              <Stamp>{item.when ? whenText(item.when, isAr) : t(copy.noDate)}</Stamp>
            </span>
          </div>
          {adChipShown(item.ad) ? (
            <span className={cn(adChipDim(item.ad) && "opacity-50")} title={t(copy.adChip)}>
              <Chip tone="run">{adChipLabel(item.ad)}</Chip>
            </span>
          ) : null}
          {item.state !== "scheduled" ? <Chip tone={stateTone(item.state)}>{t(copy.postStates[item.state])}</Chip> : null}
        </div>
        <p dir="auto" className="line-clamp-6 text-sm leading-6 whitespace-pre-wrap">
          {item.text}
        </p>
        {item.state === "failed" && item.error ? (
          <p dir="auto" className="text-destructive line-clamp-3 text-xs">
            {item.error}
          </p>
        ) : null}
      </div>
      {hasMedia ? (
        near ? (
          <PostMedia urls={item.mediaUrls} active={active} label={(n, total) => t(copy.imageOf).replace("{n}", String(n)).replace("{total}", String(total))} className="rounded-xl" style={frame} />
        ) : (
          <div className="rounded-xl" style={frame} />
        )
      ) : null}
    </div>
  )
}
