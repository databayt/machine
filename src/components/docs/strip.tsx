"use client"

// docs/strip — the guide as one horizontal strip: the Finder's columns first, the page's content right after, in a single scroller.
// A vertical wheel anywhere over it moves it sideways, eased; the keys, RTL and an inner vertical scroller (a list that really
// overflows) are handled here. A new page slides the strip to its resting place: the last two columns at the start edge. The
// frame grows to the whole window (the same node, so nothing remounts) from the button on Back's line and leaves with Esc.
import { Maximize2Icon, Minimize2Icon } from "lucide-react"
import { createContext, use, useEffect, useLayoutEffect, useRef } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { canInnerScroll, clamp, keyIsForControl, keyMove, lerpStep, nextTarget, scrollBounds, wheelPixels } from "./story-pure"

/** Full screen, held above the strip (Docs) so a page change keeps it. */
export interface Fs {
  on: boolean
  set: (on: boolean) => void
}
export const FsContext = createContext<Fs>({ on: false, set: () => {} })

interface StripApi {
  /** Run `cb` whenever the strip changes size or its fonts arrive, so a card can measure again. Returns the way to stop. */
  onResize: (cb: () => void) => () => void
  /** The strip's own height now. */
  height: () => number
}
const StripCtx = createContext<StripApi | null>(null)
export const useStrip = (): StripApi | null => use(StripCtx)

const copy = {
  full: { en: "Full screen", ar: "ملء الشاشة" },
  exit: { en: "Exit full screen", ar: "الخروج من ملء الشاشة" },
}
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * `rest` is the index of the child that rests at the start edge when `restKey` changes (a new page): the first of the last two
 * columns, with the content beside them. The first rest is instant, later ones slide.
 */
export function Strip({ lang, label, rest = 0, restKey, children }: { lang: Locale; label: string; rest?: number; restKey: string; children: React.ReactNode }) {
  const fs = use(FsContext)
  const frame = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const subs = useRef(new Set<() => void>())
  const aimTo = useRef<(to: number, smooth: boolean) => void>(() => {})
  const first = useRef(true)
  const api = useRef<StripApi>({
    onResize: (cb) => {
      subs.current.add(cb)
      return () => void subs.current.delete(cb)
    },
    height: () => scroller.current?.clientHeight ?? 0,
  })

  useEffect(() => {
    const el = scroller.current!
    const rtl = getComputedStyle(el).direction === "rtl"
    const dir = rtl ? -1 : 1
    const s = { target: null as number | null, cur: 0, raf: 0 }
    const bounds = () => scrollBounds(rtl, el.scrollWidth, el.clientWidth)
    const stop = () => {
      if (s.raf) cancelAnimationFrame(s.raf)
      s.raf = 0
      s.target = null
    }
    const tick = () => {
      if (s.target === null) return void (s.raf = 0)
      if (Math.abs(el.scrollLeft - s.cur) > 3) return stop() // moved by something else: a drag, a native key
      s.cur = lerpStep(s.cur, s.target)
      el.scrollLeft = s.cur
      if (s.cur === s.target) return stop()
      s.raf = requestAnimationFrame(tick)
    }
    const aim = (to: number, smooth = true) => {
      const [lo, hi] = bounds()
      to = clamp(to, lo, hi)
      if (!smooth || reduced()) {
        stop()
        return void (el.scrollLeft = to)
      }
      if (s.target === null) s.cur = el.scrollLeft
      s.target = to
      if (!s.raf) s.raf = requestAnimationFrame(tick)
    }
    aimTo.current = aim
    const inner = (target: EventTarget | null, dy: number) => {
      for (let n = target as HTMLElement | null; n && n !== el; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1) {
          const oy = getComputedStyle(n).overflowY
          if (oy === "auto" || oy === "scroll") return canInnerScroll(n.scrollTop, n.scrollHeight - n.clientHeight, dy)
        }
      }
      return false
    }
    const onWheel = (e: WheelEvent) => {
      const px = wheelPixels(e, 16, el.clientHeight)
      if (px === null) return stop()
      if (px === 0 || inner(e.target, px)) return
      e.preventDefault()
      const b = bounds()
      if (reduced()) return void (el.scrollLeft = clamp(el.scrollLeft + dir * px, b[0], b[1]))
      aim(nextTarget(el.scrollLeft, s.target, px, rtl, b))
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      // A card's dialog is open: its keys are its own, and the strip stays where it is.
      if (document.querySelector("[data-slot=dialog-content][data-state=open]")) return
      const m = keyMove(e.key, e.shiftKey)
      if (!m) return stop()
      const interactive = !!(e.target as HTMLElement).closest("button, a, input, textarea, select, summary, [contenteditable]")
      if (keyIsForControl(e.key, interactive)) return
      e.preventDefault()
      const [lo, hi] = bounds()
      const base = s.target ?? el.scrollLeft
      aim(m === "next" ? base + dir * el.clientWidth * 0.9 : m === "prev" ? base - dir * el.clientWidth * 0.9 : m === "home" ? 0 : rtl ? lo : hi)
    }
    const ro = new ResizeObserver(() => subs.current.forEach((f) => f()))
    ro.observe(el)
    const fonts = () => subs.current.forEach((f) => f())
    document.fonts?.ready.then(fonts)
    document.fonts?.addEventListener("loadingdone", fonts)
    el.addEventListener("wheel", onWheel, { passive: false })
    el.addEventListener("keydown", onKey)
    el.addEventListener("pointerdown", stop)
    el.addEventListener("touchstart", stop, { passive: true })
    return () => {
      stop()
      ro.disconnect()
      document.fonts?.removeEventListener("loadingdone", fonts)
      el.removeEventListener("wheel", onWheel)
      el.removeEventListener("keydown", onKey)
      el.removeEventListener("pointerdown", stop)
      el.removeEventListener("touchstart", stop)
    }
  }, [])

  // A new page: always land on the resting place (the first of the last two columns at the start edge), however long the strip is.
  useEffect(() => {
    const el = scroller.current!
    const child = el.children[rest] as HTMLElement | undefined
    const rtl = getComputedStyle(el).direction === "rtl"
    const er = el.getBoundingClientRect()
    const r = child?.getBoundingClientRect()
    const to = r ? el.scrollLeft + (rtl ? r.right - er.right : r.left - er.left) : 0
    aimTo.current(to, !first.current)
    first.current = false
  }, [restKey, rest])

  // Esc leaves full screen (before the app's own Esc handlers); Tab stays inside the frame while it is open, and focus that
  // escapes is brought back. Both let go when full screen ends.
  useLayoutEffect(() => {
    if (!fs.on) return
    const box = frame.current!
    const items = () => Array.from(box.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]")).filter((n) => n.tabIndex >= 0 && !n.hasAttribute("disabled") && n.getClientRects().length > 0)
    // A model's panel (model-panel.tsx) and a card's dialog (step-dialog.tsx) are drawn outside the frame but belong to it: each keeps the
    // focus, its own Tab and its own Esc. Esc closes the panel first, then the dialog, then full screen.
    const PANEL = "[data-slot=popover-content], [data-slot=dialog-content]"
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || Array.from(document.querySelectorAll(PANEL)).some((n) => n.getAttribute("data-state") === "open")) return
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        return fs.set(false)
      }
      if (e.key !== "Tab") return
      const list = items()
      if (!list.length) return
      const at = document.activeElement
      if (!at || !box.contains(at)) {
        e.preventDefault()
        return list[0].focus()
      }
      if (e.shiftKey && at === list[0]) (e.preventDefault(), list[list.length - 1].focus())
      else if (!e.shiftKey && at === list[list.length - 1]) (e.preventDefault(), list[0].focus())
    }
    const escaped = (e: FocusEvent) => {
      if (e.target instanceof Element && !box.contains(e.target) && !e.target.closest(PANEL)) scroller.current?.focus({ preventScroll: true })
    }
    document.addEventListener("keydown", key, true)
    document.addEventListener("focusin", escaped)
    return () => {
      document.removeEventListener("keydown", key, true)
      document.removeEventListener("focusin", escaped)
    }
  }, [fs])

  // Back from full screen: focus stays sensible (the strip) if it was lost with the frame.
  const was = useRef(fs.on)
  useEffect(() => {
    if (was.current && !fs.on && document.activeElement === document.body) scroller.current?.focus({ preventScroll: true })
    was.current = fs.on
  }, [fs.on])

  return (
    <StripCtx value={api.current}>
      <div className="relative h-full min-h-0 min-w-0 flex-1">
        <div ref={frame} dir={lang === "ar" ? "rtl" : "ltr"} data-fs={fs.on || undefined} className="relative h-full w-full data-[fs]:fixed data-[fs]:bg-muted data-[fs]:inset-0 data-[fs]:z-[100] data-[fs]:h-auto data-[fs]:w-auto data-[fs]:pt-12">
          <div ref={scroller} tabIndex={0} role="region" aria-label={label} className="flex h-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 focus-visible:ring-inset">
            {children}
          </div>
          {/* Back's line is covered in full screen, so the way out comes along. */}
          {fs.on && (
            <div className="absolute end-4 top-3">
              <FullScreenButton lang={lang} />
            </div>
          )}
        </div>
      </div>
    </StripCtx>
  )
}

/** The full-screen icon, on Back's line; in full screen it comes along in the corner. */
export function FullScreenButton({ lang }: { lang: Locale }) {
  const fs = use(FsContext)
  const label = tr(lang === "ar")(fs.on ? copy.exit : copy.full)
  const Icon = fs.on ? Minimize2Icon : Maximize2Icon
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={fs.on} onClick={() => fs.set(!fs.on)} className="flex size-6 items-center justify-center rounded text-muted-foreground/40 transition-colors hover:text-muted-foreground">
      <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
    </button>
  )
}

/**
 * A title never breaks inside a word: its size is the CSS size, or smaller so the longest word fits `avail` (the box's own width,
 * or its parent's content width). Measured as the title's min-content width.
 */
export function useFitWords(ref: React.RefObject<HTMLElement | null>) {
  const strip = useStrip()
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.fontSize = ""
      const avail = el.clientWidth
      const [w, mw] = [el.style.width, el.style.maxWidth]
      el.style.width = "min-content"
      el.style.maxWidth = "none"
      const need = el.getBoundingClientRect().width
      el.style.width = w
      el.style.maxWidth = mw
      if (need > avail && avail > 0) el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) * avail * 0.97) / need}px`
    }
    fit()
    return strip?.onResize(fit)
  }, [ref, strip])
}
