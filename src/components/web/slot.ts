"use client"

// A native webview laid over a measured box: the one place the box is measured, followed and handed to Rust.
// Shared by the Brainstorm seat (Live) and the in-app pages (PageView). The view hides when the page is
// left and while the mega menu (the `kun:menu` event) is open: a native view would sit above both.
import { useCallback, useEffect, useRef, useState } from "react"

import { useVisibleInterval } from "@/lib/use-visible-interval"

import { webHide, type Rect } from "./actions"

const same = (a: Rect | null, b: Rect) => !!a && ["x", "y", "width", "height"].every((k) => Math.abs(a[k as keyof Rect] - b[k as keyof Rect]) < 0.5)

/** `open` places the view over the rect; it runs again only when the box moved or resized. While `ready` is
 *  false (a CSS open animation is scaling the box) the view is hidden and not placed: the rect would be stale. */
export function useNativeSlot(open: (rect: Rect) => Promise<void>, ready = true) {
  const readyRef = useRef(ready)
  const slot = useRef<HTMLDivElement>(null)
  const last = useRef<Rect | null>(null)
  const menu = useRef(false)
  const [failed, setFailed] = useState(false)

  const place = useCallback(() => {
    const el = slot.current
    if (!el || menu.current || !readyRef.current) return
    const r = el.getBoundingClientRect()
    const rect: Rect = { x: r.left, y: r.top, width: r.width, height: r.height }
    if (same(last.current, rect) || rect.width < 2 || rect.height < 2) return
    last.current = rect
    open(rect).then(
      () => setFailed(false),
      () => {
        last.current = null
        setFailed(true)
      },
    )
  }, [open])

  useEffect(() => {
    readyRef.current = ready
    if (ready) place()
    else {
      last.current = null
      void webHide()
    }
  }, [ready, place])

  // A move without a resize (the sidebar settling, a scrollbar) does not wake the observer.
  useVisibleInterval(place, 400)

  useEffect(() => {
    place()
    const el = slot.current
    const ro = new ResizeObserver(place)
    if (el) ro.observe(el)
    window.addEventListener("resize", place)
    const onMenu = (e: Event) => {
      menu.current = !!(e as CustomEvent<{ open: boolean }>).detail?.open
      if (menu.current) {
        last.current = null
        void webHide()
      } else place()
    }
    window.addEventListener("kun:menu", onMenu)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", place)
      window.removeEventListener("kun:menu", onMenu)
      void webHide()
    }
  }, [place])

  return { slot, failed }
}
