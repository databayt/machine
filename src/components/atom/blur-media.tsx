"use client"

// atom — a picture or a video that arrives blurred and sharpens into focus as it loads (databayt/hogwarts' BlurImage, for a static
// export: a plain <img>/<video>, not next/image). The parent owns the box (`relative overflow-hidden` plus its ratio) so the
// scale-105 never spills. Before it loads it shows a tiny neutral blur (or `placeholder`); a URL already shown once in this
// session is in the browser's cache and skips the blur. Motion respects `prefers-reduced-motion`. Reports its natural size.
import * as React from "react"

import { cn } from "@/lib/utils"

/** The neutral 16x10 LQIP of hogwarts' blur-placeholder.ts, for media with no stored blur. */
export const NEUTRAL_BLUR = "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoQAAwAA4BaJaQAA3AA/vEAgAA="

type Common = { url: string; className?: string; /** A blur to start from (a small image), else the neutral one. */ placeholder?: string; /** The natural size, once known. */ onSize?: (w: number, h: number) => void; /** Already shown before: no blur-up. */ seen?: boolean; onSeen?: () => void }

const fade = (loaded: boolean) => cn("transition-[filter,scale,opacity] duration-700 ease-out motion-reduce:transition-none", loaded ? "scale-100 opacity-100 blur-none" : "scale-105 blur-xl motion-reduce:scale-100 motion-reduce:blur-none")
const back = (loaded: boolean, placeholder?: string): React.CSSProperties | undefined => (loaded ? undefined : { backgroundImage: `url(${placeholder ?? NEUTRAL_BLUR})`, backgroundSize: "cover" })

export function BlurImg({ url, className, placeholder, onSize, seen, onSeen }: Common) {
  const [loaded, setLoaded] = React.useState(!!seen)
  const ref = React.useRef<HTMLImageElement>(null)
  const done = React.useCallback(
    (el: HTMLImageElement) => {
      setLoaded(true)
      onSeen?.()
      onSize?.(el.naturalWidth, el.naturalHeight)
    },
    [onSeen, onSize],
  )
  // A cached picture is complete before React attaches onLoad.
  React.useEffect(() => {
    const el = ref.current
    if (el?.complete && el.naturalWidth) done(el)
  }, [url, done])
  return (
    // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
    <img ref={ref} src={url} alt="" draggable={false} onLoad={(e) => done(e.currentTarget)} style={back(loaded, placeholder)} className={cn(fade(loaded), className)} />
  )
}

export function BlurVideo({ url, className, placeholder, onSize, seen, onSeen, controls = true, muted }: Common & { controls?: boolean; muted?: boolean }) {
  const [loaded, setLoaded] = React.useState(!!seen)
  const ref = React.useRef<HTMLVideoElement>(null)
  const done = React.useCallback(
    (el: HTMLVideoElement) => {
      setLoaded(true)
      onSeen?.()
      onSize?.(el.videoWidth, el.videoHeight)
    },
    [onSeen, onSize],
  )
  React.useEffect(() => {
    const el = ref.current
    if (el && el.readyState >= 2) done(el)
  }, [url, done])
  // `#t=0.1` makes the first frame the poster without playing; a URL that has its own fragment is left alone.
  const src = url.includes("#") ? url : `${url}#t=0.1`
  return <video ref={ref} src={src} controls={controls} muted={muted} playsInline preload="metadata" onLoadedData={(e) => done(e.currentTarget)} style={back(loaded, placeholder)} className={cn(fade(loaded), className)} />
}
