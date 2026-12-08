"use client"

// social — drag a horizontal strip with the mouse (a finger or a trackpad already flicks it): kun's useDragScroll. A callback ref, so
// the listeners come and go with the node. `dragging` lets the caller suspend scroll-snap and make the cards inert mid-drag, or a
// release after a swipe lands as a click. A vertical wheel moves the strip sideways only while it has room that way.
import { useCallback, useRef, useState } from "react"

export function useDragScroll(): { ref: (node: HTMLElement | null) => void; dragging: boolean } {
  const [dragging, setDragging] = useState(false)
  const cleanup = useRef<(() => void) | null>(null)
  const ref = useCallback((node: HTMLElement | null) => {
    cleanup.current?.()
    cleanup.current = null
    if (!node) return
    const from = { x: 0, left: 0, moved: false }
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button !== 0) return
      from.x = e.clientX
      from.left = node.scrollLeft
      from.moved = false
      const move = (m: PointerEvent) => {
        const dx = m.clientX - from.x
        if (!from.moved && Math.abs(dx) < 4) return
        from.moved = true
        setDragging(true)
        node.scrollLeft = from.left - dx
      }
      const up = () => {
        window.removeEventListener("pointermove", move)
        window.removeEventListener("pointerup", up)
        requestAnimationFrame(() => setDragging(false))
      }
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
    }
    const wheel = (e: WheelEvent) => {
      if (e.deltaX !== 0) return
      const room = e.deltaY < 0 ? node.scrollLeft !== 0 : Math.abs(node.scrollLeft) + node.clientWidth < node.scrollWidth - 1
      if (!room) return
      e.preventDefault()
      node.scrollLeft += e.deltaY
    }
    node.addEventListener("pointerdown", down)
    node.addEventListener("wheel", wheel, { passive: false })
    cleanup.current = () => {
      node.removeEventListener("pointerdown", down)
      node.removeEventListener("wheel", wheel)
    }
  }, [])
  return { ref, dragging }
}
