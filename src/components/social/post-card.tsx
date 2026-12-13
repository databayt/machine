"use client"

// social — a post as a Facebook feed card: the Page's picture and name, the time, the copy, the media, the action bar. Filled with
// a real post; the placeholders for a post type are post-shape.tsx.
import { useLayoutEffect, useRef, useState } from "react"
import { MessageCircleIcon, ShareIcon, ThumbsUpIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { PlatformIcon } from "./platform-icon"
import { useRatio } from "./media-size"
import { PostMedia } from "./post-media"

export type PostMark = { src: string | null; invert: boolean; name: string | null }

export function PostCard({ mark, name, when, channel, text, media, isAr, full, active = true, textSlot, action, mediaClass, className }: { mark: PostMark; name: string; when: string; channel: string | null; text: string; media: string[]; isAr: boolean; full?: boolean; active?: boolean; /** Replaces the words (the dialog puts its editor here). */ textSlot?: React.ReactNode; /** At the header's end, where Facebook puts its "…" (the dialog's actions menu). */ action?: React.ReactNode; mediaClass?: string; className?: string }) {
  const t = tr(isAr)
  const page = mark.name || name
  const see = useSeeMore(text, full && !textSlot ? media[0] : undefined, media.length > 0)
  // The opened post fills its dialog: whole words and media when they fit; else five lines and the media takes what is left.
  const squeeze = full && !see.expanded && media.length > 0
  return (
    <article className={cn("bg-card text-card-foreground flex min-w-0 flex-col overflow-hidden rounded-xl border shadow-sm", full && (squeeze ? "min-h-0 flex-1" : "flex-1 shrink-0"), className)}>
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
          <SeeMore text={text} label={t(copy.seeMore)} see={see} />
        ) : (
          <p dir="auto" className="line-clamp-6 px-3 pb-2 text-start text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {text}
          </p>
        )
      ) : null}
      {media.length ? <PostMedia urls={media} active={active} natural={full} label={(n, total) => t(copy.imageOf).replace("{n}", String(n)).replace("{total}", String(total))} className={full ? (squeeze ? "min-h-0 flex-1 [&_img]:h-full [&_li]:h-full [&_ul]:h-full [&_video]:h-full" : "shrink-0") : (mediaClass ?? "h-56")} /> : null}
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

/** Whether the opened post's words show whole: always for words alone; with media only when both fit the dialog's height; or once "See more" is pressed. */
function useSeeMore(text: string, first: string | undefined, hasMedia: boolean) {
  const ref = useRef<HTMLParagraphElement>(null)
  const ratio = useRatio(first)
  const [open, setOpen] = useState(false)
  const [fits, setFits] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    const box = el?.closest<HTMLElement>("[role=dialog]")
    const card = el?.closest("article")
    if (!el || !box || !card || !hasMedia) return
    const chrome = [...card.querySelectorAll<HTMLElement>(":scope > header, :scope > footer")].reduce((n, x) => n + x.offsetHeight, 0)
    // NATURAL in post-media.tsx caps a piece at 32rem.
    const media = Math.min(512, card.clientWidth / ratio)
    setFits(chrome + el.scrollHeight + 8 + media + ((card.nextElementSibling as HTMLElement | null)?.offsetHeight ?? 0) <= box.clientHeight)
  }, [text, ratio, hasMedia])
  return { ref, expanded: open || !hasMedia || fits, show: () => setOpen(true) }
}

/** The opened post's words as Facebook shows them; "See more" on its own line at the words' end side (the left for Arabic). */
function SeeMore({ text, label, see }: { text: string; label: string; see: ReturnType<typeof useSeeMore> }) {
  return (
    <div dir="auto" className="flex shrink-0 flex-col px-3 pb-2">
      <p ref={see.ref} dir="auto" className={cn("text-start text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]", see.expanded ? null : "line-clamp-5")}>
        {text}
      </p>
      {see.expanded ? null : (
        <button type="button" onClick={see.show} className="text-muted-foreground hover:text-foreground cursor-pointer self-end text-sm leading-6 font-medium">
          {label}
        </button>
      )}
    </div>
  )
}
