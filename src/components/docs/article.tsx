"use client"

// docs/article — one page of the guide: the banner, its blocks (or the drawn orderchain), a slot for its children and the
// previous/next links. Both views draw it; it is a `@container`, so its type and grids follow the width of the pane it
// sits in, not the window's.
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { PAGES, type Page } from "./config"
import { Flow, TrackTable } from "./flow"
import OrderView from "./order"

export const blue = "text-blue-600 underline-offset-4 transition-colors hover:underline dark:text-blue-400"
const stationNav = { prev: { en: "Previous station", ar: "المحطة السابقة" }, next: { en: "Next station", ar: "المحطة التالية" } }
const pageNav = { prev: { en: "Previous page", ar: "الصفحة السابقة" }, next: { en: "Next page", ar: "الصفحة التالية" } }

export function Article({
  page,
  lang,
  onPick,
  children,
}: {
  page: Page
  lang: Locale
  /** Open another page: a station of the chain figure, a child, previous or next. */
  onPick: (id: string) => void
  /** Where a page's children are listed, before previous/next: the icons view draws them as tiles, the columns view in its next column. */
  children?: React.ReactNode
}) {
  const t = tr(lang === "ar")
  // The stations of a chain sit side by side under their parent: step from one to the next at the foot of the page.
  const parent = page.parent ? PAGES.find((p) => p.id === page.parent) : undefined
  const nav = parent && parent.parent ? pageNav : stationNav
  const siblings = page.parent ? PAGES.filter((p) => p.parent === page.parent) : []
  const at = siblings.findIndex((p) => p.id === page.id)
  const prev = at > 0 ? siblings[at - 1] : null
  const next = at >= 0 && at < siblings.length - 1 ? siblings[at + 1] : null

  return (
    // The orderchain artifact's look: cobalt title strip, Space Grotesk titles, Inter text, cobalt accents.
    <article className="@container flex flex-col gap-8 font-docs text-base [--primary-foreground:#fff] [--primary:#1240e0] dark:[--primary:#5b7cff] [&_h1]:font-docs-head [&_h2]:font-docs-head [&_h3]:font-docs-head [&_p]:max-w-[70ch]">
      <header className="flex flex-col gap-3 bg-[#1240e0] px-6 py-8 text-white @min-[40rem]:px-10 @min-[40rem]:py-11">
        <h1 className="text-balance text-3xl font-bold leading-[1.05] tracking-[-0.02em] @min-[40rem]:text-5xl">{t(page.heading ?? page.title)}</h1>
        <p className="text-[17px] leading-relaxed text-[#dfe6ff]">{t(page.lead)}</p>
      </header>
      {page.view === "order" && <OrderView lang={lang} onStation={onPick} />}
      {page.blocks.map((b, i) => (
        <section key={i} className="flex flex-col gap-3">
          {b.head && <h2 className="text-xl font-semibold tracking-[-0.02em]">{t(b.head)}</h2>}
          {b.lines?.map((l) => (
            <p key={l.en} className="leading-relaxed">
              {t(l)}
            </p>
          ))}
          {b.flow && <Flow flow={b.flow} lang={lang} />}
          {b.track && <TrackTable rows={b.track} lang={lang} />}
          {b.items && (
            <ul className="flex list-disc flex-col gap-2 ps-5 leading-relaxed marker:text-muted-foreground">
              {b.items.map((it) => (
                <li key={it.en}>{t(it)}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {children}
      {(prev || next) && (
        <nav className="flex items-center justify-between gap-4 border-t pt-4 text-sm">
          {prev ? (
            <button type="button" onClick={() => onPick(prev.id)} className={`flex items-center gap-1.5 ${blue}`}>
              <ArrowLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
              {t(nav.prev)}: {t(prev.title)}
            </button>
          ) : (
            <span />
          )}
          {next && (
            <button type="button" onClick={() => onPick(next.id)} className={`flex items-center gap-1.5 ${blue}`}>
              {t(nav.next)}: {t(next.title)}
              <ArrowRightIcon className="size-3.5 rtl:rotate-180" aria-hidden />
            </button>
          )}
        </nav>
      )}
    </article>
  )
}
