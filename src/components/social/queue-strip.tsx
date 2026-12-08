"use client"

// social — the Queue's strip: one small thumbnail per post. A click goes to the post; a pointer drag (mouse or pen) rearranges
// the ones that may move; Alt and the arrow keys do the same from the keyboard (plain arrows go to the neighbour). Where a drop
// lands is read from the thumbnails' own places, so it is right in a right-to-left row too.
import { useEffect, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { Thumb } from "./parts"
import { clampIndex, indexAtX, isMovable, keyTarget, stateTone, stepDelta } from "./queue-pure"
import type { QueueItem } from "./types"

const DOT = { muted: "bg-muted-foreground", ok: "bg-emerald-500", run: "bg-amber-500", fail: "bg-red-500" } as const
const SLOP = 5

type Drag = { key: string; over: number; x: number; y: number }

export function QueueStrip({ items, current, onGo, onMove, hold, isAr, now }: { items: QueueItem[]; current: number; onGo: (i: number) => void; onMove: (key: string, to: number) => void; /** Keeps the list as it is while a drag lasts; returns the release. */ hold: () => () => void; isAr: boolean; now: number }) {
  const t = tr(isAr)
  const cells = useRef<(HTMLLIElement | null)[]>([])
  const list = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const swallow = useRef(false)
  const latest = useRef({ items, onMove, now })
  latest.current = { items, onMove, now }

  useEffect(() => {
    cells.current[current]?.scrollIntoView({ inline: "nearest", block: "nearest" })
  }, [current])

  const down = (e: React.PointerEvent, i: number) => {
    if (e.pointerType === "touch" || e.button !== 0) return
    const item = items[i]
    if (!item || !isMovable(item, now)) return
    const start = { x: e.clientX, y: e.clientY }
    let live = false
    let release: (() => void) | null = null
    let over = i
    const rects = () => cells.current.map((c) => c?.getBoundingClientRect() ?? { left: 0, right: 0 })
    const move = (m: PointerEvent) => {
      if (!live && Math.hypot(m.clientX - start.x, m.clientY - start.y) < SLOP) return
      if (!live) release = hold()
      live = true
      const box = list.current?.getBoundingClientRect()
      // Near an edge the strip scrolls by itself, so a post can be taken to a place that is not on screen yet.
      if (box && list.current) {
        if (m.clientX < box.left + 28) list.current.scrollLeft -= 14
        else if (m.clientX > box.right - 28) list.current.scrollLeft += 14
      }
      over = indexAtX(rects(), m.clientX)
      setDrag({ key: item.key, over, x: m.clientX, y: m.clientY })
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      setDrag(null)
      if (!live) return
      // The click that follows a drag must not open the post.
      swallow.current = true
      requestAnimationFrame(() => (swallow.current = false))
      if (over !== i) latest.current.onMove(item.key, over)
      release?.()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  const key = (e: React.KeyboardEvent, i: number) => {
    const d = stepDelta(e.key, isAr)
    if (!d) return
    e.preventDefault()
    if (e.altKey) {
      const to = keyTarget(items, items[i]?.key ?? "", d, now)
      if (to !== null) onMove(items[i]?.key ?? "", to)
      return
    }
    const next = clampIndex(i + d, items.length)
    onGo(next)
    cells.current[next]?.querySelector("button")?.focus()
  }

  const ghost = drag ? items.find((x) => x.key === drag.key) : null
  return (
    <>
      <ul ref={list} className="no-scrollbar flex gap-1.5 overflow-x-auto py-1" aria-label={t(copy.queueTab)}>
        {items.map((x, i) => {
          const movable = isMovable(x, now)
          return (
            <li
              key={x.key}
              ref={(el) => {
                cells.current[i] = el
              }}
              className="shrink-0"
            >
              <button
                type="button"
                aria-label={`${t(copy.slideOf).replace("{n}", String(i + 1)).replace("{total}", String(items.length))}, ${t(copy.postStates[x.state])}${movable ? `. ${t(copy.moveHint)}` : ""}`}
                aria-current={i === current}
                onPointerDown={(e) => down(e, i)}
                onKeyDown={(e) => key(e, i)}
                onClick={() => !swallow.current && onGo(i)}
                className={cn(
                  "bg-muted relative block size-14 touch-pan-x overflow-hidden rounded-lg ring-2 transition select-none",
                  movable ? "cursor-grab" : "cursor-pointer",
                  drag?.key === x.key ? "opacity-40" : null,
                  drag && drag.over === i && drag.key !== x.key ? "ring-foreground" : i === current ? "ring-foreground/60" : "ring-transparent hover:ring-foreground/20",
                )}
              >
                {x.mediaUrls[0] ? <Thumb url={x.mediaUrls[0]} className="pointer-events-none" /> : <span dir="auto" className="text-muted-foreground line-clamp-3 p-1 text-start text-[9px] leading-tight">{x.text}</span>}
                <span className={cn("absolute start-1 bottom-1 size-2 rounded-full ring-1 ring-background", DOT[stateTone(x.state)])} />
              </button>
            </li>
          )
        })}
      </ul>
      {drag && ghost ? (
        <span aria-hidden style={{ left: drag.x + 8, top: drag.y + 8 }} className="bg-muted pointer-events-none fixed z-[70] size-12 overflow-hidden rounded-lg opacity-80 shadow-lg">
          {ghost.mediaUrls[0] ? <Thumb url={ghost.mediaUrls[0]} /> : null}
        </span>
      ) : null}
    </>
  )
}
