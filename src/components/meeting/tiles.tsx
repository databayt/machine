"use client"

// meeting — the room's pieces: one tile per person (or screen) and the round buttons of the floating bar.
import { useEffect, useRef } from "react"
import type { Participant } from "livekit-client"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { initialOf } from "./pure"

export interface TileSpec {
  key: string
  participant: Participant
  screen: boolean
}

/** The source of a track, compared as text (the library's enum is only loaded in the browser). */
export const sourceOf = (p: { source: unknown }): string => String(p.source)

export function Control({ label, on, accent = false, disabled = false, onClick, children }: { label: string; on: boolean; accent?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  // On: a quiet round button; off: the white one that says "this is muted".
  const off = accent ? false : !on
  return (
    <Button
      size="icon-lg"
      variant="ghost"
      className={cn(
        "size-11 rounded-full text-white [&_svg]:stroke-[1.75]",
        off ? "bg-red-600 hover:bg-red-600/90 hover:text-white" : accent && on ? "bg-white text-neutral-900 hover:bg-white/90 hover:text-neutral-900" : "bg-white/10 hover:bg-white/20 hover:text-white",
      )}
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/** One tile: the person's camera (or their screen), their name over it; a letter when there is no video. Remote audio plays from here. */
export function Tile({ spec, you, isLocal }: { spec: TileSpec; you: string; isLocal: boolean }) {
  const { participant: p, screen } = spec
  const video = useRef<HTMLVideoElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const pubs = [...p.trackPublications.values()]
  const want = screen ? "screen_share" : "camera"
  const shown = pubs.find((x) => sourceOf(x) === want && x.track && !x.isMuted)
  // What is attached is decided by these ids, so a mute elsewhere does not re-attach everything.
  const videoKey = shown?.trackSid ?? ""
  const audioKey = isLocal || screen ? "" : pubs.filter((x) => String(x.track?.kind) === "audio" && x.track).map((x) => x.trackSid).join()
  const name = (p.name || p.identity || "").trim()

  useEffect(() => {
    const el = video.current
    const track = shown?.track
    if (!el || !track) return
    track.attach(el)
    return () => {
      track.detach(el)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoKey])

  useEffect(() => {
    const div = host.current
    if (!div || !audioKey) return
    const attached = pubs.flatMap((x) => (String(x.track?.kind) === "audio" && x.track ? [x.track] : []))
    for (const track of attached) div.appendChild(track.attach())
    return () => {
      for (const track of attached) for (const el of track.detach()) el.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioKey])

  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl bg-neutral-800">
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        className={cn("absolute inset-0 size-full", screen ? "object-contain" : "object-cover", isLocal && !screen && "-scale-x-100", !shown && "hidden")}
      />
      {!shown && (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center text-4xl font-medium text-neutral-300">
          {initialOf(name)}
        </span>
      )}
      <span className="absolute bottom-2 start-2 max-w-[calc(100%-1rem)] truncate rounded-md bg-black/55 px-2 py-0.5 text-xs text-white" dir="auto">
        {isLocal ? you : name}
      </span>
      <div ref={host} hidden />
    </div>
  )
}
