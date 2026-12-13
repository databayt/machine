"use client"

// social — a post as a Facebook feed card: the Page's picture and name, the time, the copy, the media, the action bar. Filled with
// a real post; the placeholders for a post type are post-shape.tsx.
import { useLayoutEffect, useRef, useState } from "react"
import { MessageCircleIcon, ShareIcon, ThumbsUpIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { PlatformIcon } from "./platform-icon"
import { PostMedia } from "./post-media"

export type PostMark = { src: string | null; invert: boolean; name: string | null }

export function PostCard({ mark, name, when, channel, text, media, isAr, full, active = true, textSlot, action, mediaClass, className }: { mark: PostMark; name: string; when: string; channel: string | null; text: string; media: string[]; isAr: boolean; full?: boolean; active?: boolean; /** Replaces the words (the dialog puts its editor here). */ textSlot?: React.ReactNode; /** At the header's end, where Facebook puts its "…" (the dialog's actions menu). */ action?: React.ReactNode; mediaClass?: string; className?: string }) {
  const t = tr(isAr)
  const page = mark.name || name
  return (
    <article className={cn("bg-card text-card-foreground flex min-w-0 flex-col overflow-hidden rounded-xl border shadow-sm", className)}>
      <header className="flex items-center gap-2 p-3 pb-2">
        {mark.src ? (
          // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
          <img src={mark.src} alt="" className={cn("size-9 shrink-0 rounded-full", mark.invert ? "bg-muted object-contain p-1 dark:invert" : "object-cover")} />
        ) : (
          <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full text-sm font-medium">{[...page][0]}</span>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span dir="auto" className="truncate text-sm font-semibold">
            {page}
          </span>
          <span className="text-muted-foreground flex items-center gap-1 text-xs">
            <bdi className="tabular-nums">{when}</bdi>
            {channel ? <PlatformIcon id={channel} className="size-3" /> : null}
          </span>
        </div>
        {action}
      </header>
      {textSlot ? (
        <div className="px-3 pb-2">{textSlot}</div>
      ) : text ? (
        full ? (
          <SeeMore text={text} label={t(copy.seeMore)} />
        ) : (
          <p dir="auto" className="line-clamp-6 px-3 pb-2 text-start text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {text}
          </p>
        )
      ) : null}
      {media.length ? <PostMedia urls={media} active={active} natural={full} label={(n, total) => t(copy.imageOf).replace("{n}", String(n)).replace("{total}", String(total))} className={full ? undefined : (mediaClass ?? "h-56")} /> : null}
      <footer aria-hidden className="text-muted-foreground mt-auto flex items-center justify-around border-t p-2 text-xs">
        <span className="flex items-center gap-1">
          <ThumbsUpIcon className="size-3.5" />
          {t(copy.like)}
        </span>
        <span className="flex items-center gap-1">
          <MessageCircleIcon className="size-3.5" />
          {t(copy.comment)}
        </span>
        <span className="flex items-center gap-1">
          <ShareIcon className="size-3.5" />
          {t(copy.share)}
        </span>
      </footer>
    </article>
  )
}

/** The opened post's words as Facebook shows them: five lines, then "See more" (only when there is more), which opens the rest in place. */
function SeeMore({ text, label }: { text: string; label: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)
  // The measure can miss (the dialog still animating, fonts late), so a long text always offers the rest too.
  const long = text.split("\n").length > 5 || [...text].length > 220
  useLayoutEffect(() => {
    const el = ref.current
    if (el && !open) setCut(el.scrollHeight > el.clientHeight + 1)
  }, [text, open])
  // "See more" lies over the end of the last line (the left for Arabic), as Facebook puts it: it adds no height, so the dialog does not scroll.
  return (
    <div dir="auto" className="relative px-3 pb-2">
      <p ref={ref} dir="auto" className={cn("text-start text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]", open ? null : "line-clamp-5")}>
        {text}
      </p>
      {(cut || long) && !open ? (
        <button type="button" onClick={() => setOpen(true)} className="bg-card text-muted-foreground hover:text-foreground absolute end-3 bottom-2 cursor-pointer ps-1 text-sm leading-6 font-medium before:content-['…_']">
          {label}
        </button>
      ) : null}
    </div>
  )
}
