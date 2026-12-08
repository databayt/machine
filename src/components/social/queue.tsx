"use client"

// social — Queue: every post in one row of full-width slides (media on one side, words on the other), scrolled sideways, with a
// strip of small thumbnails under it for the whole queue. The data is use-queue.ts; a click on a post opens post-dialog.tsx.
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { PostDialog } from "./post-dialog"
import { planMove } from "./queue-pure"
import { QueueSlide } from "./queue-slide"
import { QueueStrip } from "./queue-strip"
import type { QueueItem } from "./types"
import { usePending } from "./use-pending"
import { useQueue } from "./use-queue"
import type { Social } from "./use-social"

export function QueueView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const q = useQueue(true)
  const failed = usePending(s, isAr, () => void q.reload())
  const [curKey, setCurKey] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const row = useRef<HTMLUListElement>(null)
  const slides = useRef<(HTMLLIElement | null)[]>([])
  const snapshot = useRef<QueueItem | null>(null)

  const items = q.items
  const index = Math.max(0, items.findIndex((x) => x.key === curKey))
  const now = Date.now()
  const opened = openKey ? (items.find((x) => x.key === openKey) ?? snapshot.current) : null
  if (opened && openKey) snapshot.current = items.find((x) => x.key === openKey) ?? snapshot.current

  // The slide most in view is the current one; its video may play, the others pause.
  const count = items.length
  useEffect(() => {
    const root = row.current
    if (!root) return
    const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setCurKey((e.target as HTMLElement).dataset.key ?? null)), { root, threshold: 0.6 })
    slides.current.slice(0, count).forEach((el) => el && seen.observe(el))
    return () => seen.disconnect()
  }, [count])

  const go = (i: number) => {
    const x = items[Math.max(0, Math.min(count - 1, i))]
    if (!x) return
    setCurKey(x.key)
    slides.current[items.indexOf(x)]?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })
  }
  // After a move the current post is somewhere else in the row: bring it back into view.
  const lastIndex = useRef(0)
  useEffect(() => {
    if (index !== lastIndex.current && curKey) slides.current[index]?.scrollIntoView({ inline: "start", block: "nearest" })
    lastIndex.current = index
  }, [index, curKey])

  const move = useMemo(() => (key: string, to: number) => void q.move(planMove(items, key, to, Date.now())), [items, q])

  if (!s.config) return null
  if (!q.loaded) return <Muted>{t(copy.loading)}</Muted>
  return (
    <div className="flex flex-col gap-2">
      {q.error && count === 0 ? <ErrorLine error={q.error} /> : null}
      <ErrorLine error={q.notice ?? failed} />
      {s.pending.map((p) => (
        <p key={p.id} dir="auto" className="text-muted-foreground flex items-center gap-2 text-xs">
          <span className="bg-amber-500/15 text-amber-700 dark:text-amber-400 rounded-full px-2 py-0.5">{t(copy.askingKun)}</span>
          <span className="min-w-0 truncate">{p.brief}</span>
        </p>
      ))}
      {count === 0 && !q.error && s.pending.length === 0 ? <Muted>{t(copy.emptyQueue)}</Muted> : null}
      {count > 0 ? (
        <>
          <div className="group/row relative">
            <ul
              ref={row}
              tabIndex={0}
              aria-label={t(copy.queueTab)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === "ArrowRight") go(index + (isAr ? -1 : 1))
                else if (e.key === "ArrowLeft") go(index + (isAr ? 1 : -1))
              }}
              className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none"
            >
              {items.map((x, i) => (
                <li
                  key={x.key}
                  ref={(el) => {
                    slides.current[i] = el
                  }}
                  data-key={x.key}
                  className="w-full shrink-0 snap-start px-9"
                >
                  <QueueSlide item={x} config={s.config as NonNullable<Social["config"]>} isAr={isAr} index={i} near={Math.abs(i - index) <= 1} active={i === index} onOpen={() => setOpenKey(x.key)} />
                </li>
              ))}
            </ul>
            {count > 1 ? (
              <>
                <button type="button" aria-label={t(copy.prev)} disabled={index === 0} onClick={() => go(index - 1)} className="bg-muted absolute start-0 top-24 grid size-7 cursor-pointer place-items-center rounded-full shadow disabled:hidden">
                  <ChevronLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
                </button>
                <button type="button" aria-label={t(copy.next)} disabled={index === count - 1} onClick={() => go(index + 1)} className="bg-muted absolute end-0 top-24 grid size-7 cursor-pointer place-items-center rounded-full shadow disabled:hidden">
                  <ChevronRightIcon className="size-4 rtl:rotate-180" aria-hidden />
                </button>
              </>
            ) : null}
          </div>
          <QueueStrip items={items} current={index} onGo={go} onMove={move} hold={q.hold} isAr={isAr} now={now} />
        </>
      ) : null}
      {opened ? <PostDialog item={opened} s={s} q={q} isAr={isAr} onClose={() => setOpenKey(null)} /> : null}
    </div>
  )
}
