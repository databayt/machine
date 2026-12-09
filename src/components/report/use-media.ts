"use client"

// report — what the dialog reads from the browser window: the media query that picks dialog or sheet, and the
// visible part of the screen above the keyboard.
import * as React from "react"

/** SSR-safe media query: false on the server and first paint, then the real value. */
export function useMediaQuery(query: string): boolean {
  return React.useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(query)
      mql.addEventListener("change", notify)
      return () => mql.removeEventListener("change", notify)
    },
    () => window.matchMedia(query).matches,
    () => true
  )
}


/** The visible part of the screen in layout-viewport coordinates (above the keyboard). */
export function useVisualViewportFrame(active: boolean): { top: number; height: number } | null {
  const [frame, setFrame] = React.useState<{ top: number; height: number } | null>(null)
  React.useEffect(() => {
    if (!active) return
    const vv = window.visualViewport
    if (!vv) return
    const update = () =>
      setFrame({ top: Math.round(vv.offsetTop), height: Math.round(vv.height) })
    update()
    vv.addEventListener("resize", update)
    vv.addEventListener("scroll", update)
    return () => {
      vv.removeEventListener("resize", update)
      vv.removeEventListener("scroll", update)
      setFrame(null)
    }
  }, [active])
  return active ? frame : null
}
