"use client"

// sales — the film a message's `{video}` link stands for.
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import type { T } from "../support/parts"
import { copy } from "./config"
import type { PreviewVideo } from "./types"

/** The film in its upright frame; `active={false}` (a slide out of view) pauses it. */
export function MessageVideo({ video, t, active = true, className }: { video: PreviewVideo; t: T; active?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!active) ref.current?.pause()
  }, [active])
  return <video ref={ref} controls playsInline preload="none" poster={video.poster ?? undefined} src={video.url} aria-label={t(copy.videoLabel)} className={cn("bg-muted aspect-[9/16] shrink-0 rounded-xl object-cover", className)} />
}
