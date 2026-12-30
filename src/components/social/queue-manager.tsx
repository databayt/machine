"use client"

// social — "config queue": the footer repo's posts as rows in a dialog as wide as the chat input (43rem = max-w-3xl minus lg:px-10;
// as tall as the opened post and the Edit post panel: min(46rem, 100vh - 8rem)). Bare: no header, no footer, no ticks, no close icon (Escape or a click outside closes it). Each row is
// two lines of words and a thumbnail; a click opens the post's editor (post-dialog: text, media, date, pause / resume).
import { useLayoutEffect, useRef, useState } from "react"

import { Dialog } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { MorphContent, type Origin } from "./morph-content"
import { startIndex } from "./queue-pure"
import { indexAtPoint, NO_FILTER, readsRtl } from "./queue-manager-pure"
import { movable, QueueRow, type RowHands } from "./queue-row"
import type { QueueItem } from "./types"
import type { Intent } from "./use-post-dialog"
import { PostBody } from "./post-dialog"
import { useQueueManager } from "./use-queue-manager"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"


export function QueueManager({ q, s, isAr, brand, from, onClose }: { q: ReturnType<typeof useQueue>; s: Social; isAr: boolean; brand?: string; /** The card "config queue" was pressed in: the dialog grows out of it. */ from?: Origin; onClose: () => void }) {
  const t = tr(isAr)
  const m = useQueueManager(q, isAr)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [intent, setIntent] = useState<Intent>("idle")
  // A drag: the grip is held on `drag`, the pointer is over `over`; on release the post takes that place (dates stay, order changes).
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const rows = useRef<(HTMLLIElement | null)[]>([])
  const [postBusy, setPostBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  // The list leaves the card while a post is open; it comes back where it was.
  const scrolled = useRef(0)
  // The list is the footer repo's brand only (hogwarts → balqalam), matched as the queue spells it; no brand, every post.
  const want = brand?.toLowerCase()
  const brandKey = want ? (m.all.find((x) => x.brand.toLowerCase() === want)?.brand ?? brand ?? null) : null
  const { setFilter } = m
  // Before the first paint: the dialog never shows another brand's rows for a frame.
  useLayoutEffect(() => setFilter({ ...NO_FILTER, brand: brandKey }), [setFilter, brandKey])
  // Once, when the brand's rows are first there: the list opens on today's post, the earlier ones above it.
  const box = useRef<HTMLDivElement | null>(null)
  const placed = useRef(false)
  useLayoutEffect(() => {
    const first = rows.current[0]
    const row = rows.current[startIndex(m.shown)]
    if (placed.current || m.filter.brand !== brandKey || !m.shown.length || !box.current || !first || !row) return
    placed.current = true
    box.current.scrollTop = row.offsetTop - first.offsetTop
    scrolled.current = box.current.scrollTop
  }, [m.shown, m.filter.brand, brandKey])
  const hands: RowHands = { open: (x, i = "idle") => (setIntent(i), setOpenKey(x.key)), setTime: m.setTime, reload: q.reload }
  // Click and hold (220 ms, or a press that moves 6 px) starts a drag on the row itself; the click that ends a drag opens nothing.
  const press = useRef<{ key: string; x: number; y: number; timer: number } | null>(null)
  const dragged = useRef(false)
  const overAt = (x: number, y: number) => m.shown[indexAtPoint(rows.current.slice(0, m.shown.length).map((el) => el?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0 }), x, y)]?.key ?? null
  const end = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
    setDrag(null)
    setOver(null)
  }
  const grip = (x: QueueItem): React.HTMLAttributes<HTMLLIElement> =>
    movable(x)
      ? {
          onPointerDown: (e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("input, [data-no-drag]")) return
            const el = e.currentTarget
            const id = e.pointerId
            const start = () => (el.setPointerCapture(id), setDrag(x.key), setOver(x.key))
            press.current = { key: x.key, x: e.clientX, y: e.clientY, timer: window.setTimeout(start, 220) }
          },
          onPointerMove: (e) => {
            const p = press.current
            if (!p || p.key !== x.key) return
            if (drag !== x.key) {
              if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
              window.clearTimeout(p.timer)
              e.currentTarget.setPointerCapture(e.pointerId)
              setDrag(x.key)
            }
            setOver(overAt(e.clientX, e.clientY))
          },
          onPointerUp: () => {
            if (drag) {
              dragged.current = true
              if (over && over !== drag) m.drop(drag, over)
            }
            end()
          },
          onPointerCancel: end,
          onClickCapture: (e) => {
            if (dragged.current) (e.preventDefault(), e.stopPropagation())
            dragged.current = false
          },
        }
      : {}
  // The list's direction follows its words, not the UI's language: Arabic posts read right to left, the close icon and the
  // scrollbar move to the right with them.
  // The scroll box is the whole dialog (no padded header or footer): the scrollbar runs edge to edge, the padding scrolls with the rows.
  const rtl = m.shown.length ? readsRtl(m.shown.map((x) => x.text)) : isAr
  const opened = openKey ? (m.all.find((x) => x.key === openKey) ?? null) : null
  return (
    <Dialog open onOpenChange={(o) => !o && (opened ? !postBusy && setOpenKey(null) : !m.busy && setClosing(true))}>
      <MorphContent label={t(opened ? copy.openPost : copy.managerTitle)} closing={closing} onClosed={onClose} from={from} width={opened ? 390 : (from?.width ?? 688)} contentKey={opened ? `${opened.key}-${intent}` : "list"} dir={(opened ? isAr : rtl) ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        {opened ? (
          <PostBody item={opened} s={s} q={q} isAr={isAr} intent={intent} onClose={() => setOpenKey(null)} onBusy={setPostBusy} />
        ) : (
          <>
        <div
          ref={(el) => {
            box.current = el
            if (el) el.scrollTop = scrolled.current
          }}
          onScroll={(e) => (scrolled.current = e.currentTarget.scrollTop)}
          className="min-h-0 flex-1 space-y-2 overflow-y-auto px-14 py-5">
          <ErrorLine error={m.message} />
          {m.shown.length === 0 ? (
            <Muted>{t(copy.nothingShown)}</Muted>
          ) : (
            <ul aria-label={t(copy.queueTab)} className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
              {m.shown.map((x, i) => (
                <QueueRow
                  key={x.key}
                  rowRef={(el) => {
                    rows.current[i] = el
                  }}
                  item={x}
                  isAr={isAr}
                  rtl={rtl}
                  hands={hands}
                  busy={m.busy}
                  dragging={drag === x.key}
                  over={!!drag && over === x.key && over !== drag}
                  grip={grip(x)}
                />
              ))}
            </ul>
          )}
        </div>
          </>
        )}
      </MorphContent>
    </Dialog>
  )
}
