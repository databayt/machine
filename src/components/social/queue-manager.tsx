"use client"

// social — "config queue": the footer repo's posts as rows in a dialog as wide as the chat input (43rem = max-w-3xl minus lg:px-10;
// as tall as the opened post and the Edit post panel: min(46rem, 100vh - 8rem)). Bare: no header, no footer, no ticks; only a close icon in the top-left corner. Each row is
// two lines of words and a thumbnail; a click opens the post's editor (post-dialog: text, media, date, pause / resume).
import { useEffect, useRef, useState } from "react"
import { XIcon } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { indexAtPoint, NO_FILTER } from "./queue-manager-pure"
import { QueueRow, type RowHands } from "./queue-row"
import type { Intent } from "./use-post-dialog"
import { PostDialog } from "./post-dialog"
import { useQueueManager } from "./use-queue-manager"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"


export function QueueManager({ q, s, isAr, brand, onClose }: { q: ReturnType<typeof useQueue>; s: Social; isAr: boolean; brand?: string; onClose: () => void }) {
  const t = tr(isAr)
  const m = useQueueManager(q, isAr)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [intent, setIntent] = useState<Intent>("idle")
  // A drag: the grip is held on `drag`, the pointer is over `over`; on release the post takes that place (dates stay, order changes).
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const rows = useRef<(HTMLLIElement | null)[]>([])
  // The list is the footer repo's brand only (hogwarts → balqalam), matched as the queue spells it; no brand, every post.
  const want = brand?.toLowerCase()
  const brandKey = want ? (m.all.find((x) => x.brand.toLowerCase() === want)?.brand ?? brand ?? null) : null
  const { setFilter } = m
  useEffect(() => setFilter({ ...NO_FILTER, brand: brandKey }), [setFilter, brandKey])
  const hands: RowHands = { open: (x, i = "idle") => (setIntent(i), setOpenKey(x.key)), pause: m.pause, resume: m.resume, setTime: m.setTime }
  const grip = (key: string): React.HTMLAttributes<HTMLButtonElement> => ({
    onPointerDown: (e) => (e.currentTarget.setPointerCapture(e.pointerId), setDrag(key), setOver(key)),
    onPointerMove: (e) => {
      if (drag !== key) return
      const i = indexAtPoint(rows.current.slice(0, m.shown.length).map((el) => el?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0 }), e.clientX, e.clientY)
      setOver(m.shown[i]?.key ?? null)
    },
    onPointerUp: () => {
      if (drag && over && over !== drag) m.drop(drag, over)
      setDrag(null)
      setOver(null)
    },
    onPointerCancel: () => (setDrag(null), setOver(null)),
  })
  const opened = openKey ? (m.all.find((x) => x.key === openKey) ?? null) : null
  return (
    <Dialog open onOpenChange={(o) => !o && !m.busy && onClose()}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()} className="flex h-[min(46rem,calc(100vh-8rem))] flex-col gap-2 overflow-hidden px-4 pt-11 pb-4 sm:max-w-[43rem]">
        <DialogTitle className="sr-only">{t(copy.managerTitle)}</DialogTitle>
        <DialogDescription className="sr-only">{t(copy.queueTab)}</DialogDescription>
        <button type="button" aria-label={t(copy.closeQueue)} onClick={() => !m.busy && onClose()} className="text-muted-foreground hover:text-foreground absolute top-3 left-3 grid size-7 cursor-pointer place-items-center rounded-full hover:bg-muted">
          <XIcon className="size-4" aria-hidden />
        </button>
        <ErrorLine error={m.message} />
        <div className="min-h-0 flex-1 overflow-y-auto">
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
                  hands={hands}
                  busy={m.busy}
                  dragging={drag === x.key}
                  over={!!drag && over === x.key && over !== drag}
                  grip={grip(x.key)}
                />
              ))}
            </ul>
          )}
        </div>
        {opened ? <PostDialog key={`${opened.key}-${intent}`} item={opened} s={s} q={q} isAr={isAr} intent={intent} onClose={() => setOpenKey(null)} /> : null}
      </DialogContent>
    </Dialog>
  )
}
