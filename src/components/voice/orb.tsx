"use client"

// voice — the orb of live voice mode: a circle of flowing blue and white light on a canvas. Four motions:
// idle drifts, listening breathes with the mic, thinking swirls slowly, speaking pulses with the voice.
// Our own drawing (no library): soft radial blobs on slow orbits inside a clipped circle, a bright core.
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

export type OrbMode = "idle" | "listening" | "thinking" | "speaking"

interface OrbProps {
  mode: OrbMode
  /** 0..1, read every frame (a ref's value or a function: no re-render per frame). */
  level?: () => number
  onClick?: () => void
  label?: string
  className?: string
}

interface Blob {
  r: number // orbit radius (fraction of the orb radius)
  s: number // angular speed
  p: number // phase
  size: number // blob radius (fraction)
  hue: number // 0 = white, 1 = deep blue
}

const BLOBS: Blob[] = [
  { r: 0.42, s: 0.31, p: 0.0, size: 0.62, hue: 0.9 },
  { r: 0.5, s: -0.23, p: 1.7, size: 0.55, hue: 0.45 },
  { r: 0.3, s: 0.47, p: 3.1, size: 0.5, hue: 1 },
  { r: 0.55, s: -0.37, p: 4.4, size: 0.46, hue: 0.0 },
  { r: 0.2, s: 0.6, p: 5.6, size: 0.42, hue: 0.7 },
]

const mix = (a: number, b: number, t: number) => a + (b - a) * t
// white (hue 0) to deep blue (hue 1)
const rgb = (h: number, a: number) => `rgba(${Math.round(mix(255, 37, h))},${Math.round(mix(255, 99, h))},${Math.round(mix(255, 235, h))},${a})`

/** Per-mode motion: speed of the flow, how far the blobs swell with energy, and the swirl. */
function motion(mode: OrbMode, e: number) {
  switch (mode) {
    case "listening":
      return { speed: 0.7 + e * 1.2, swell: 0.1 + e * 0.5, swirl: 0, glow: 0.35 + e * 0.5 }
    case "thinking":
      return { speed: 0.5, swell: 0.05, swirl: 1, glow: 0.45 }
    case "speaking":
      return { speed: 1.1 + e * 1.4, swell: 0.12 + e * 0.8, swirl: 0, glow: 0.4 + e * 0.6 }
    default:
      return { speed: 0.3, swell: 0.04, swirl: 0, glow: 0.3 }
  }
}

export function Orb({ mode, level, onClick, label, className }: OrbProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const live = useRef({ mode, level })
  live.current = { mode, level }

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const g = canvas.getContext("2d")
    if (!g) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
    let raf = 0
    let t = 0
    let last = performance.now()
    let e = 0 // smoothed energy
    let spin = 0 // accumulated swirl angle

    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const dpr = window.devicePixelRatio || 1
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr))
      if (canvas.width !== w || canvas.height !== w) {
        canvas.width = w
        canvas.height = w
      }
      const { mode: m, level: lv } = live.current
      const target = reduce.matches ? 0 : Math.min(1, lv?.() ?? 0)
      e += (target - e) * Math.min(1, dt * 12)
      const mo = motion(m, e)
      if (!reduce.matches) {
        t += dt * mo.speed
        spin += dt * mo.swirl * 1.1
      }
      draw(g, w, t, spin, e, mo)
      if (!reduce.matches && document.visibilityState === "visible") raf = requestAnimationFrame(frame)
    }
    const start = () => {
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    const onVis = () => {
      if (document.visibilityState === "visible") start() // a hidden window stops drawing at the next frame
    }
    const onMotion = () => start()
    document.addEventListener("visibilitychange", onVis)
    reduce.addEventListener("change", onMotion)
    start()
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener("visibilitychange", onVis)
      reduce.removeEventListener("change", onMotion)
    }
  }, [])

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={label}
      title={label}
      className={cn(
        "relative aspect-square w-[min(62vw,22rem)] shrink-0 rounded-full outline-none transition-transform duration-300 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
        onClick && "cursor-pointer active:scale-[0.98]",
        className,
      )}
    >
      <canvas ref={ref} aria-hidden className="size-full rounded-full" />
    </button>
  )
}

function draw(g: CanvasRenderingContext2D, size: number, t: number, spin: number, e: number, mo: ReturnType<typeof motion>) {
  const c = size / 2
  const R = size * 0.48 * (1 + (mo.swell - 0.04) * 0.12) // the whole orb swells a little with energy
  g.clearRect(0, 0, size, size)
  g.save()
  g.beginPath()
  g.arc(c, c, R, 0, Math.PI * 2)
  g.clip()

  // The body: pale at the top, blue below.
  const body = g.createLinearGradient(c, c - R, c, c + R)
  body.addColorStop(0, rgb(0.05, 1))
  body.addColorStop(0.55, rgb(0.45, 1))
  body.addColorStop(1, rgb(0.85, 1))
  g.fillStyle = body
  g.fillRect(0, 0, size, size)

  // The flow: blobs on slow orbits; swirl rotates the whole constellation.
  for (const b of BLOBS) {
    const a = b.p + t * b.s * 2 + spin * (b.s > 0 ? 1 : -0.7)
    const wob = 1 + 0.25 * Math.sin(t * 0.9 + b.p * 2)
    const x = c + Math.cos(a) * b.r * R * wob
    const y = c + Math.sin(a * 1.13) * b.r * R * wob
    const rad = b.size * R * (1 + mo.swell * (0.5 + 0.5 * Math.sin(t * 2 + b.p)))
    const grad = g.createRadialGradient(x, y, 0, x, y, rad)
    grad.addColorStop(0, rgb(b.hue, 0.85))
    grad.addColorStop(1, rgb(b.hue, 0))
    g.fillStyle = grad
    g.fillRect(0, 0, size, size)
  }

  // The core: a soft white light that brightens with energy.
  const core = g.createRadialGradient(c, c * (1 - 0.1), 0, c, c, R * (0.55 + e * 0.25))
  core.addColorStop(0, `rgba(255,255,255,${0.35 + mo.glow * 0.45})`)
  core.addColorStop(1, "rgba(255,255,255,0)")
  g.fillStyle = core
  g.fillRect(0, 0, size, size)

  // The rim: a thin lighter edge so the orb reads on a white page.
  const rim = g.createRadialGradient(c, c, R * 0.82, c, c, R)
  rim.addColorStop(0, "rgba(255,255,255,0)")
  rim.addColorStop(1, "rgba(255,255,255,0.28)")
  g.fillStyle = rim
  g.fillRect(0, 0, size, size)
  g.restore()

  g.beginPath()
  g.arc(c, c, R - 0.5, 0, Math.PI * 2)
  g.strokeStyle = "rgba(37,99,235,0.18)"
  g.lineWidth = Math.max(1, size / 300)
  g.stroke()
}
