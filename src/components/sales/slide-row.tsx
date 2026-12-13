"use client"

// sales — the Social Queue's row: one full-width slide per view, scrolled sideways, the arrows under it at the start side and the
// underlined "config …" link on its own line. The link hands over the card it sits in, so its dialog grows out of it.
import { useEffect, useRef, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { tr } from "@/components/chat/config"

import type { Origin } from "../social/morph-content"
import { slideCopy } from "./config-queue"

type Props<T> = {
  items: T[]
  keyOf: (item: T) => string
  isAr: boolean
  /** The row's name for a screen reader. */
  label: string
  link: string
  onLink: (from?: Origin) => void
  /** `active`: the slide most in view. */
  render: (item: T, active: boolean) => React.ReactNode
}

export function SlideRow<T>({ items, keyOf, isAr, label, link, onLink, render }: Props<T>) {
  const t = tr(isAr)
  const [curKey, setCurKey] = useState<string | null>(null)
  const row = useRef<HTMLUListElement>(null)
  const slides = useRef<(HTMLLIElement | null)[]>([])
  const count = items.length
  const index = Math.max(0, items.findIndex((x) => keyOf(x) === curKey))

  useEffect(() => {
    const root = row.current
    if (!root) return
    const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setCurKey((e.target as HTMLElement).dataset.key ?? null)), { root, threshold: 0.6 })
    slides.current.slice(0, count).forEach((el) => el && seen.observe(el))
    return () => seen.disconnect()
  }, [count])

  const go = (i: number) => {
    const to = Math.max(0, Math.min(count - 1, i))
    const x = items[to]
    if (x === undefined) return
    setCurKey(keyOf(x))
    slides.current[to]?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })
  }
  const arrow = "bg-muted grid size-7 cursor-pointer place-items-center rounded-full disabled:opacity-40"

  return (
    <div className="flex flex-col gap-2">
      {count > 0 ? (
        <ul
          ref={row}
          tabIndex={0}
          aria-label={label}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return
            if (e.key === "ArrowRight") go(index + (isAr ? -1 : 1))
            else if (e.key === "ArrowLeft") go(index + (isAr ? 1 : -1))
          }}
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none"
        >
          {items.map((x, i) => (
            <li
              key={keyOf(x)}
              ref={(el) => {
                slides.current[i] = el
              }}
              data-key={keyOf(x)}
              className="w-full shrink-0 snap-start px-1"
            >
              {render(x, i === index)}
            </li>
          ))}
        </ul>
      ) : null}
      {count > 1 ? (
        <div className="flex items-center gap-1 ps-1">
          <button type="button" aria-label={t(slideCopy.prev)} disabled={index === 0} onClick={() => go(index - 1)} className={arrow}>
            <ChevronLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
          </button>
          <button type="button" aria-label={t(slideCopy.next)} disabled={index === count - 1} onClick={() => go(index + 1)} className={arrow}>
            <ChevronRightIcon className="size-4 rtl:rotate-180" aria-hidden />
          </button>
        </div>
      ) : null}
      <button type="button" onClick={(e) => onLink(e.currentTarget.closest("form")?.getBoundingClientRect())} className="text-muted-foreground hover:text-foreground w-fit cursor-pointer ps-1 text-xs underline underline-offset-4">
        {link}
      </button>
    </div>
  )
}
