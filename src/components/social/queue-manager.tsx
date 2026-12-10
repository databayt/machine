"use client"

// social — "config queue": the whole queue as a grid of tiles, in the manner of an iOS home screen's edit mode. Filters on top (platform,
// brand, state, type). A tap selects a tile; Arrange (or a long press) makes the tiles jiggle with a ✕ and lets a drag reorder them
// (the dates stay, the posts move between them). Selected tiles are acted on together in the bar: Edit, Spread, Move to date, a single
// date and time, Archive, Delete. The state and ops are use-queue-manager.ts; the rules are queue-manager-pure.ts.
import { useRef, useState } from "react"
import { createPortal } from "react-dom"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { PlatformIcon } from "./platform-icon"
import { distinct, indexAtPoint, isFiltered, NO_FILTER, type Filter } from "./queue-manager-pure"
import { QueueManagerBar } from "./queue-manager-bar"
import { QueueTile } from "./queue-tile"
import { isMovable } from "./queue-pure"
import { labelOf } from "./pure"
import type { QueueItem, QueueState } from "./types"
import { useQueueManager } from "./use-queue-manager"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"

const STATES: QueueState[] = ["waiting", "scheduled", "sending", "failed", "published"]
const SLOP = 5
const HOLD_MS = 500
/** The tiles' jiggle: a small tilt, off for people who ask for less motion. */
const JIGGLE = "@keyframes kun-jiggle{0%{transform:rotate(-1.2deg)}50%{transform:rotate(1.2deg)}100%{transform:rotate(-1.2deg)}}.kun-jiggle{animation:kun-jiggle .26s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.kun-jiggle{animation:none}}"

type Drag = { key: string; over: string | null; x: number; y: number }

export function QueueManager({ q, s, isAr, onClose, onEdit }: { q: ReturnType<typeof useQueue>; s: Social; isAr: boolean; onClose: () => void; /** Resolves to a sentence when the post could not be opened for editing. */ onEdit: (item: QueueItem) => Promise<string | null> }) {
  const t = tr(isAr)
  const m = useQueueManager(q, isAr)
  const cells = useRef<Map<string, HTMLLIElement>>(new Map())
  const [drag, setDrag] = useState<Drag | null>(null)
  const swallow = useRef(false)
  const now = Date.now()
  const set = (f: Partial<Filter>) => m.setFilter((cur) => ({ ...cur, ...f }))

  /** Pointer down on a tile: a long press enters arrange mode; in arrange mode a drag moves a movable tile onto another. */
  const down = (e: React.PointerEvent, item: QueueItem) => {
    if (e.pointerType === "touch" || e.button !== 0) return
    const start = { x: e.clientX, y: e.clientY }
    const press = m.arrange ? null : setTimeout(() => ((swallow.current = true), m.setArrange(true)), HOLD_MS)
    let live = false
    let over: string | null = null
    let release: (() => void) | null = null
    const keys = () => m.shown.map((x) => x.key)
    const move = (ev: PointerEvent) => {
      const far = Math.hypot(ev.clientX - start.x, ev.clientY - start.y) >= SLOP
      if (far) clearTimeout(press ?? undefined)
      if (!m.arrange || (!far && !live) || !isMovable(item, Date.now())) return
      if (!live) release = q.hold()
      live = true
      const ks = keys()
      const at = indexAtPoint(ks.map((k) => cells.current.get(k)?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0 }), ev.clientX, ev.clientY)
      over = ks[at] ?? null
      setDrag({ key: item.key, over, x: ev.clientX, y: ev.clientY })
    }
    const up = () => {
      clearTimeout(press ?? undefined)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      setDrag(null)
      if (!live) return
      swallow.current = true
      requestAnimationFrame(() => (swallow.current = false))
      if (over && over !== item.key) m.drop(item.key, over)
      release?.()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }
  const tap = (item: QueueItem) => {
    if (swallow.current) return
    if (m.arrange && !isMovable(item, Date.now()) && !m.selected.has(item.key)) m.say(t(copy.notMovable))
    m.toggle(item.key)
  }

  const channels = distinct(m.all, (x) => x.channel)
  const brands = distinct(m.all, (x) => x.brand)
  const chip = (on: boolean) => cn("inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs transition-colors", on ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")
  const row = (label: string, body: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground w-16 shrink-0 text-xs">{label}</span>
      {body}
    </div>
  )
  const all = (on: boolean, off: () => void) => (
    <button type="button" aria-pressed={on} onClick={off} className={chip(on)}>
      {t(copy.allOf)}
    </button>
  )
  const ghost = drag ? m.all.find((x) => x.key === drag.key) : null
  return (
    <Dialog open onOpenChange={(o) => !o && !m.busy && onClose()}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()} className="flex h-[calc(100vh-2rem)] max-h-[calc(100vh-2rem)] flex-col gap-3 overflow-hidden sm:max-w-4xl">
        <style>{JIGGLE}</style>
        <div className="flex items-center gap-2">
          <DialogTitle className="flex-1 text-base font-medium">{t(copy.managerTitle)}</DialogTitle>
          <DialogDescription className="sr-only">{t(copy.queueTab)}</DialogDescription>
          <Button type="button" size="sm" variant={m.arrange ? "default" : "outline"} aria-pressed={m.arrange} onClick={() => m.setArrange(!m.arrange)}>
            {m.arrange ? t(copy.arrangeDone) : t(copy.arrange)}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t(copy.cancel)}
          </Button>
        </div>
        <div className="flex flex-col gap-1.5">
          {row(
            t(copy.fPlatform),
            <>
              {all(m.filter.channel === null, () => set({ channel: null }))}
              {channels.map((c) => (
                <button key={c} type="button" aria-pressed={m.filter.channel === c} title={c} aria-label={c} onClick={() => set({ channel: m.filter.channel === c ? null : c })} className={cn(chip(m.filter.channel === c), "px-2")}>
                  <PlatformIcon id={c} color className="size-4 text-current" />
                </button>
              ))}
            </>,
          )}
          {brands.length > 1
            ? row(
                t(copy.fBrand),
                <>
                  {all(m.filter.brand === null, () => set({ brand: null }))}
                  {brands.map((b) => (
                    <button key={b} type="button" aria-pressed={m.filter.brand === b} onClick={() => set({ brand: m.filter.brand === b ? null : b })} className={chip(m.filter.brand === b)}>
                      {labelOf(s.config?.products ?? [], b, isAr)}
                    </button>
                  ))}
                </>,
              )
            : null}
          {row(
            t(copy.fState),
            <>
              {all(m.filter.state === null, () => set({ state: null }))}
              {STATES.filter((x) => m.all.some((i) => i.state === x)).map((x) => (
                <button key={x} type="button" aria-pressed={m.filter.state === x} onClick={() => set({ state: m.filter.state === x ? null : x })} className={chip(m.filter.state === x)}>
                  {t(copy.postStates[x])}
                </button>
              ))}
            </>,
          )}
          {row(
            t(copy.fType),
            <>
              {all(m.filter.type === null, () => set({ type: null }))}
              {(["image", "video", "text"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={m.filter.type === x} onClick={() => set({ type: m.filter.type === x ? null : x })} className={chip(m.filter.type === x)}>
                  {t(copy.types[x])}
                </button>
              ))}
              {isFiltered(m.filter) ? (
                <button type="button" onClick={() => m.setFilter(NO_FILTER)} className="text-muted-foreground hover:text-foreground ms-1 cursor-pointer text-xs underline">
                  {t(copy.clearSel)}
                </button>
              ) : null}
              <button type="button" onClick={m.selectShown} className="text-muted-foreground hover:text-foreground ms-auto cursor-pointer text-xs underline">
                {t(copy.selectShown)}
              </button>
            </>,
          )}
        </div>
        <ErrorLine error={m.message} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {m.shown.length === 0 ? (
            <Muted>{t(copy.nothingShown)}</Muted>
          ) : (
            <ul aria-label={t(copy.queueTab)} className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] items-start gap-x-3 gap-y-4 p-2">
              {m.shown.map((x) => (
                <QueueTile
                  key={x.key}
                  item={x}
                  isAr={isAr}
                  selected={m.selected.has(x.key)}
                  arrange={m.arrange}
                  movable={isMovable(x, now)}
                  over={drag?.over === x.key && drag.key !== x.key}
                  lifted={drag?.key === x.key}
                  onToggle={() => tap(x)}
                  onRemove={() => m.askRemove(x.key)}
                  onDown={(e) => down(e, x)}
                  label={`${t(copy.postStates[x.state])}, ${x.text.slice(0, 40)}`}
                  removeLabel={t(copy.removeTile)}
                  tileRef={(el) => void (el ? cells.current.set(x.key, el) : cells.current.delete(x.key))}
                />
              ))}
            </ul>
          )}
        </div>
        {m.chosen.length > 0 ? <QueueManagerBar key={m.chosen.length === 1 ? m.chosen[0]?.key : "many"} m={m} isAr={isAr} onEdit={() => void (m.chosen[0] && onEdit(m.chosen[0]).then((note) => note && m.say(note)))} /> : null}
        {drag && ghost
          ? createPortal(
              <span aria-hidden style={{ left: drag.x + 8, top: drag.y + 8 }} className="bg-muted pointer-events-none fixed z-[70] grid size-12 place-items-center overflow-hidden rounded-lg opacity-80 shadow-lg">
                {ghost.channel ? <PlatformIcon id={ghost.channel} color className="size-6" /> : null}
              </span>,
              document.body,
            )
          : null}
      </DialogContent>
    </Dialog>
  )
}
