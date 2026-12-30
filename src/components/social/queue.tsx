"use client"

// social — Queue: every post in one row of full-width slides (the media at its true ratio, the words beside it), scrolled sideways;
// it opens on today's post (startIndex), the earlier ones a step back; under the row, the arrows at the start side (under the words), and "config queue" on its own line below them. The data is use-queue.ts; a click on a post opens post-dialog.tsx.
import { useEffect, useRef, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { PostDialog } from "./post-dialog"
import type { Origin } from "./morph-content"
import { QueueManager } from "./queue-manager"
import { startIndex } from "./queue-pure"
import { QueueSlide } from "./queue-slide"
import type { QueueItem } from "./types"
import { usePending } from "./use-pending"
import { useQueue } from "./use-queue"
import type { Social } from "./use-social"

export function QueueView({ s, isAr, brand }: { s: Social; isAr: boolean; /** The brand the footer repo picks: the config-queue list shows only its posts. */ brand?: string }) {
  const t = tr(isAr)
  const q = useQueue(true)
  const failed = usePending(s, isAr, () => void q.reload())
  const [curKey, setCurKey] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  // Open with the card it grows out of: the chat box, which holds the settings.
  const [manage, setManage] = useState<{ from?: Origin } | null>(null)
  const row = useRef<HTMLUListElement>(null)
  const slides = useRef<(HTMLLIElement | null)[]>([])
  const snapshot = useRef<QueueItem | null>(null)

  const items = q.items
  // Until a post is in view (or when the one in view left the queue), today's post is the current one.
  const found = items.findIndex((x) => x.key === curKey)
  const index = found >= 0 ? found : startIndex(items)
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
  // On opening, and after a move put the current post somewhere else in the row: bring it into view. Nothing counts as done
  // until the slide is there.
  const lastIndex = useRef(0)
  useEffect(() => {
    const el = slides.current[index]
    if (!el) return
    if (index !== lastIndex.current) el.scrollIntoView({ inline: "start", block: "nearest" })
    lastIndex.current = index
  }, [index, curKey, count, q.loaded])

  // The config may still be on its way (the brand marks fall back to the initial letter); the posts do not wait for it.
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
                  className="w-full shrink-0 snap-start px-1"
                >
                  <QueueSlide item={x} config={s.config} isAr={isAr} index={i} near={Math.abs(i - index) <= 1} active={i === index} onOpen={() => setOpenKey(x.key)} />
                </li>
              ))}
            </ul>
          </div>
          {count > 1 ? (
            <div className="flex items-center gap-1 ps-1">
              <button type="button" aria-label={t(copy.prev)} disabled={index === 0} onClick={() => go(index - 1)} className="bg-muted grid size-7 cursor-pointer place-items-center rounded-full disabled:opacity-40">
                <ChevronLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
              </button>
              <button type="button" aria-label={t(copy.next)} disabled={index === count - 1} onClick={() => go(index + 1)} className="bg-muted grid size-7 cursor-pointer place-items-center rounded-full disabled:opacity-40">
                <ChevronRightIcon className="size-4 rtl:rotate-180" aria-hidden />
              </button>
            </div>
          ) : null}
          <button type="button" onClick={(e) => setManage({ from: e.currentTarget.closest("form")?.getBoundingClientRect() })} className="text-muted-foreground hover:text-foreground w-fit cursor-pointer ps-1 text-xs underline underline-offset-4">
            {t(copy.configQueue)}
          </button>
        </>
      ) : null}
      {manage ? (
        <QueueManager
          q={q}
          s={s}
          isAr={isAr}
          brand={brand}
          from={manage.from}
          onClose={() => setManage(null)}
        />
      ) : null}
      {opened ? <PostDialog item={opened} s={s} q={q} isAr={isAr} onClose={() => setOpenKey(null)} /> : null}
    </div>
  )
}
