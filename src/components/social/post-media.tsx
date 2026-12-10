"use client"

// social — a post's own media: a video with its controls, one picture, several pictures that swipe. Each piece blurs in as it loads
// (atom/blur-media.tsx) and reports its true size (media-size.ts).
// Boxed (the queue slide): the caller gives the box its ratio, the media covers it (so nothing is cropped and no bars show).
// `natural` (the open post): the piece shows whole at its own ratio, up to a sensible height, then contained. Only the visible post
// may play: `active={false}` pauses every video.
import { ChevronRightIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { cn } from "@/lib/utils"

import { markSeen, rememberSize, wasSeen } from "./media-size"
import { isVideoUrl } from "./pure"

const NATURAL = "block h-auto max-h-[32rem] w-full bg-black object-contain"

function One({ url, natural, className }: { url: string; natural?: boolean; className?: string }) {
  const common = { url, seen: wasSeen(url), onSeen: () => markSeen(url), onSize: (w: number, h: number) => rememberSize(url, w, h) }
  return isVideoUrl(url) ? (
    <BlurVideo {...common} className={cn(natural ? NATURAL : "size-full object-cover", className)} />
  ) : (
    <BlurImg {...common} className={cn(natural ? NATURAL.replace("bg-black ", "") : "size-full object-cover", className)} />
  )
}

export function PostMedia({ urls, active = true, natural, label, className, style }: { urls: string[]; active?: boolean; natural?: boolean; label?: (n: number, total: number) => string; className?: string; style?: React.CSSProperties }) {
  const root = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLUListElement>(null)
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (!active) root.current?.querySelectorAll("video").forEach((v) => v.pause())
  }, [active])
  if (urls.length === 0) return null
  if (urls.length === 1) {
    return (
      <div ref={root} style={style} className={cn("flex items-center justify-center overflow-hidden", natural && "bg-muted/60", className)}>
        <One url={urls[0] as string} natural={natural} />
      </div>
    )
  }
  // The slide nearest the middle of the strip, read from the boxes (right to left safe).
  const nearest = () => {
    const box = strip.current?.getBoundingClientRect()
    if (!box || !strip.current) return
    const mid = box.left + box.width / 2
    let best = 0
    let dist = Infinity
    ;[...strip.current.children].forEach((li, i) => {
      const r = li.getBoundingClientRect()
      const d = Math.abs(r.left + r.width / 2 - mid)
      if (d < dist) (dist = d), (best = i)
    })
    setAt(best)
  }
  const go = (to: number) => strip.current?.children[Math.max(0, Math.min(urls.length - 1, to))]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
  const arrow = "bg-background/85 absolute top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full shadow-sm disabled:hidden"
  return (
    <div ref={root} style={style} className={cn("relative overflow-hidden", natural && "bg-muted/60", className)}>
      <ul ref={strip} onScroll={nearest} className={cn("no-scrollbar flex snap-x snap-mandatory items-center overflow-x-auto overscroll-x-contain", natural ? "w-full" : "size-full")}>
        {urls.map((u, i) => (
          <li key={u + i} className={cn("w-full shrink-0 snap-center", natural ? null : "size-full")} aria-label={label?.(i + 1, urls.length)}>
            <One url={u} natural={natural} />
          </li>
        ))}
      </ul>
      <button type="button" disabled={at === 0} onClick={() => go(at - 1)} aria-label="‹" className={cn(arrow, "start-2")}>
        <ChevronRightIcon className="size-4 ltr:rotate-180" aria-hidden />
      </button>
      <button type="button" disabled={at === urls.length - 1} onClick={() => go(at + 1)} aria-label="›" className={cn(arrow, "end-2")}>
        <ChevronRightIcon className="size-4 rtl:rotate-180" aria-hidden />
      </button>
      <span dir="ltr" className="bg-background/80 pointer-events-none absolute end-2 top-2 rounded-full px-2 py-0.5 text-[11px] tabular-nums">
        {at + 1}/{urls.length}
      </span>
    </div>
  )
}
