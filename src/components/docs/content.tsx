"use client"

// docs — the built-in guide: an index of pages (blue links), then the page. Typed data (config.ts), no browser, no fetch.
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { PageShell } from "../shell/page"
import { childrenOf, copy, depthOf, PAGES } from "./config"
import { Flow, TrackTable } from "./flow"
import OrderView from "./order"
import { IndexLink, SplitLayout } from "./layout"

const blue = "text-blue-600 underline-offset-4 transition-colors hover:underline dark:text-blue-400"
const stationNav = { prev: { en: "Previous station", ar: "المحطة السابقة" }, next: { en: "Next station", ar: "المحطة التالية" } }
const pageNav = { prev: { en: "Previous page", ar: "الصفحة السابقة" }, next: { en: "Next page", ar: "الصفحة التالية" } }
const upLink = { en: "Up to", ar: "إلى" }

export default function DocsContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [id, setId] = useState<string | null>(null)
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]
  // A new page (or the index) opens at its top, not where the last one was scrolled to.
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => top.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 }), [id])
  // The stations of a chain sit side by side under their parent: step from one to the next at the foot of the page.
  const parent = page.parent ? PAGES.find((p) => p.id === page.parent) : undefined
  const children = page.view === "order" ? [] : childrenOf(page.id)
  const nav = parent && parent.parent ? pageNav : stationNav
  const siblings = page.parent ? PAGES.filter((p) => p.parent === page.parent) : []
  const at = siblings.findIndex((p) => p.id === page.id)
  const prev = at > 0 ? siblings[at - 1] : null
  const next = at >= 0 && at < siblings.length - 1 ? siblings[at + 1] : null

  return (
    <PageShell title={t(copy.title)} className="max-w-[1240px]" aside={
        id === null ? undefined : (
          <div className="flex items-center gap-4">
            <IndexLink label={t(copy.index)} onClick={() => setId(null)} />
            {parent && parent.parent && (
              <button type="button" onClick={() => setId(parent.id)} className={`flex items-center gap-1.5 text-sm ${blue}`}>
                <ArrowLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
                {t(upLink)} {t(parent.title)}
              </button>
            )}
          </div>
        )
      }>
      <div ref={top} className="contents">
      <SplitLayout label={t(copy.guide)} items={PAGES.map((p) => ({ id: p.id, label: t(p.title), depth: depthOf(p) as 0 | 1 | 2 }))} active={id === null ? null : page.id} onPick={setId} indexLabel={t(copy.index)} wide bare>
        {/* The order-chain artifact's look: cobalt title strip, Space Grotesk titles, Inter text, cobalt accents. */}
        <article className="flex flex-col gap-8 font-docs text-base [--primary-foreground:#fff] [--primary:#1240e0] dark:[--primary:#5b7cff] [&_h1]:font-docs-head [&_h2]:font-docs-head [&_h3]:font-docs-head [&_p]:max-w-[70ch]">
          <header className="flex flex-col gap-3 bg-[#1240e0] px-6 py-8 text-white sm:px-10 sm:py-11">
            <h1 className="text-balance text-3xl font-bold leading-[1.05] tracking-[-0.02em] sm:text-5xl">{t(page.heading ?? page.title)}</h1>
            <p className="text-[17px] leading-relaxed text-[#dfe6ff]">{t(page.lead)}</p>
          </header>
          {page.view === "order" && <OrderView lang={lang} onStation={setId} />}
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
          {children.length > 0 && (
            <ul className="flex flex-col gap-3">
              {children.map((ch) => (
                <li key={ch.id} className="flex flex-col gap-0.5">
                  <button type="button" onClick={() => setId(ch.id)} className={`w-fit text-start text-base ${blue}`}>
                    {t(ch.title)}
                  </button>
                  <span className="text-sm text-muted-foreground">{t(ch.lead)}</span>
                </li>
              ))}
            </ul>
          )}
          {(prev || next) && (
            <nav className="flex items-center justify-between gap-4 border-t pt-4 text-sm">
              {prev ? (
                <button type="button" onClick={() => setId(prev.id)} className={`flex items-center gap-1.5 ${blue}`}>
                  <ArrowLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
                  {t(nav.prev)}: {t(prev.title)}
                </button>
              ) : (
                <span />
              )}
              {next && (
                <button type="button" onClick={() => setId(next.id)} className={`flex items-center gap-1.5 ${blue}`}>
                  {t(nav.next)}: {t(next.title)}
                  <ArrowRightIcon className="size-3.5 rtl:rotate-180" aria-hidden />
                </button>
              )}
            </nav>
          )}
        </article>
      </SplitLayout>
      </div>
    </PageShell>
  )
}
