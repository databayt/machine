"use client"

// sales — what a school will read: the opener's text with its blanks as small tags, and the film its `{video}` blank stands for.
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import type { T } from "../support/parts"
import { copy } from "./config"
import type { Preview, PreviewVideo } from "./types"

/** The text's direction is its own language's, not the screen's. */
export const textDir = (lang: string): "rtl" | "ltr" | "auto" => (lang === "ar" ? "rtl" : lang === "en" ? "ltr" : "auto")

function filled(text: string, t: T) {
  return text.split(/(\{\w+\})/g).map((part, i) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1]
    if (!key) return part
    const blank = copy.blanks[key as keyof typeof copy.blanks]
    return (
      <span key={i} className="bg-foreground/10 rounded px-1 text-xs">
        {blank ? t(blank) : key}
      </span>
    )
  })
}

export function MessageText({ preview, t, className }: { preview: Preview; t: T; className?: string }) {
  return (
    <div dir={textDir(preview.lang)} className={cn("space-y-1.5 text-start text-sm leading-6", className)}>
      {preview.body.split(/\n{2,}/).map((p, i) => (
        <p key={i} className="whitespace-pre-wrap">
          {filled(p, t)}
        </p>
      ))}
    </div>
  )
}

/** The film in its upright frame; `active={false}` (a slide out of view) pauses it. */
export function MessageVideo({ video, t, active = true, className }: { video: PreviewVideo; t: T; active?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!active) ref.current?.pause()
  }, [active])
  return <video ref={ref} controls playsInline preload="none" poster={video.poster ?? undefined} src={video.url} aria-label={t(copy.videoLabel)} className={cn("bg-muted aspect-[9/16] shrink-0 rounded-xl object-cover", className)} />
}
