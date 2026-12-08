"use client"

// docs/article — one page of the guide as the content of the strip: the big title with its description, then one group per block
// (a plain heading above its cards in a row), the page's children when the icons view brings them, and the previous/next links.
// The Finder passes its columns in front; the icons view passes none. Left to right, right to left in Arabic, by itself.
import { useRef } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Group, List, Para, Plain } from "./cards"
import { PAGES, type Page } from "./config"
import { Flow, StatusDot } from "./flow"
import { orderGroups } from "./order"
import { FsContext, Strip, useFitWords } from "./strip"
import { listAsCards, neighbours } from "./story-pure"

export const blue = "text-blue-600 underline-offset-4 transition-colors hover:underline dark:text-blue-400"
const link = "text-start text-blue-600 underline underline-offset-4 dark:text-blue-400"
const copy = {
  kids: { en: "Pages in this one", ar: "صفحات داخل هذه الصفحة" },
  prev: { en: "Previous", ar: "السابق" },
  next: { en: "Next", ar: "التالي" },
  up: { en: "Up to", ar: "إلى" },
  first: { en: "From the start", ar: "من البداية" },
}
export { FsContext }

/** The first column of the content: the title, then the description under it. The longest word of the title always fits. */
function Banner({ page, lang }: { page: Page; lang: Locale }) {
  const t = tr(lang === "ar")
  const title = useRef<HTMLHeadingElement>(null)
  useFitWords(title)
  return (
    <header className="flex h-full w-96 shrink-0 flex-col gap-5 ps-2 font-docs">
      <h1 ref={title} className="font-docs-head text-5xl leading-[1.05] font-bold text-balance tracking-[-0.02em]">
        {t(page.heading ?? page.title)}
      </h1>
      <p className="text-[17px] leading-relaxed text-muted-foreground">{t(page.lead)}</p>
    </header>
  )
}

export function Article({
  page,
  lang,
  onPick,
  columns,
  rest,
  children,
}: {
  page: Page
  lang: Locale
  /** Open another page: a station of the chain, a child, the previous or next page. */
  onPick: (id: string) => void
  /** The Finder's columns, drawn in front of the content in the same strip. */
  columns?: React.ReactNode
  /** The index of the child the strip rests on after a new page: the first of the last two columns. */
  rest?: number
  /** The page's children as tiles (the icons view); the columns view lists them in its next column. */
  children?: React.ReactNode
}) {
  const t = tr(lang === "ar")
  const nb = neighbours(page, PAGES)
  const groups: React.ReactNode[] = []
  if (page.view === "order")
    orderGroups(lang, onPick).forEach((o) =>
      groups.push(
        <Group key={o.key} head={o.head && t(o.head)} top={!o.head}>
          {o.lead && <Para>{t(o.lead)}</Para>}
          {o.body}
        </Group>,
      ),
    )
  page.blocks.forEach((b, k) => {
    const items = b.items?.map(t)
    groups.push(
      <Group key={`b${k}`} head={b.head && t(b.head)}>
        {b.lines?.map((l) => <Para key={l.en}>{t(l)}</Para>)}
        {items && (listAsCards(items) ? items.map((x, i) => <Plain key={i} className="w-60">{x}</Plain>) : <List items={items} />)}
        {b.flow && (
          <div className="max-h-full shrink-0 overflow-y-auto">
            <Flow flow={b.flow} lang={lang} />
          </div>
        )}
        {b.track?.map((r) => (
          <Plain key={r.text.en} className="w-60">
            <p>{t(r.text)}</p>
            <code dir="ltr" className="mt-2 block font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
              {r.code}
            </code>
            <div className="mt-2">
              <StatusDot status={r.status} lang={lang} word />
            </div>
          </Plain>
        ))}
      </Group>,
    )
  })
  if (children)
    groups.push(
      <Group key="kids" head={t(copy.kids)}>
        <Plain className="w-[min(44rem,80vw)]">{children}</Plain>
      </Group>,
    )
  const nextLabel = nb.kind === "up" ? copy.up : nb.kind === "first" ? copy.first : copy.next

  return (
    <Strip lang={lang} label={t(page.title)} rest={rest ?? 0} restKey={page.id}>
      {columns}
      <div className="flex h-full min-w-0 shrink-0 items-stretch gap-12 px-4 pb-3 pt-1.5 font-docs">
        <Banner page={page} lang={lang} />
        {groups}
        {(nb.prev || nb.next) && (
          <nav className="flex h-full shrink-0 flex-col gap-2 pe-8 text-sm" aria-label={t(page.title)}>
            <div className="min-h-7" aria-hidden />
            {nb.prev && (
              <button type="button" onClick={() => onPick(nb.prev!.id)} className={link}>
                {t(copy.prev)}: {t(nb.prev.title)}
              </button>
            )}
            {nb.next && (
              <button type="button" onClick={() => onPick(nb.next!.id)} className={link}>
                {t(nextLabel)}: {t(nb.next.title)}
              </button>
            )}
          </nav>
        )}
      </div>
    </Strip>
  )
}
