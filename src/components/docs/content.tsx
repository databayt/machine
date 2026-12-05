"use client"

// docs — the built-in guide: an index of pages (blue links), then the page. Typed data (config.ts), no browser, no fetch.
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { PageShell } from "../shell/page"
import { openExternal } from "../web/actions"
import { copy, PAGES } from "./config"
import OrderView from "./order"
import { SplitLayout } from "./layout"

const blue = "text-blue-600 underline-offset-4 transition-colors hover:underline dark:text-blue-400"
const stationNav = { prev: { en: "Previous station", ar: "المحطة السابقة" }, next: { en: "Next station", ar: "المحطة التالية" } }

export default function DocsContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [id, setId] = useState<string | null>(null)
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]
  // A new page (or the index) opens at its top, not where the last one was scrolled to.
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => top.current?.scrollIntoView({ block: "start" }), [id])
  // The stations of a chain sit side by side under their parent: step from one to the next at the foot of the page.
  const siblings = page.parent ? PAGES.filter((p) => p.parent === page.parent) : []
  const at = siblings.findIndex((p) => p.id === page.id)
  const prev = at > 0 ? siblings[at - 1] : null
  const next = at >= 0 && at < siblings.length - 1 ? siblings[at + 1] : null

  return (
    <PageShell title={t(copy.title)} className="max-w-[1240px]">
      <div ref={top} className="scroll-mt-24" />
      <SplitLayout label={t(copy.guide)} items={PAGES.map((p) => ({ id: p.id, label: t(p.title), indent: !!p.parent }))} active={id === null ? null : page.id} onPick={setId} indexLabel={t(copy.index)} wide>
        {/* The order-chain artifact's look: cobalt title strip, Space Grotesk titles, Inter text, cobalt accents. */}
        <article className="flex flex-col gap-8 font-docs text-base [--primary-foreground:#fff] [--primary:#1240e0] dark:[--primary:#5b7cff] [&_h1]:font-docs-head [&_h2]:font-docs-head [&_h3]:font-docs-head [&_p]:max-w-[70ch]">
          <header className="flex flex-col gap-3 bg-[#1240e0] px-6 py-8 text-white sm:px-10 sm:py-11">
            {page.eyebrow && <p className="font-docs-head text-sm font-medium uppercase tracking-[0.08em] text-[#dfe6ff]">{t(page.eyebrow)}</p>}
            <h1 className="text-balance text-3xl font-bold leading-[1.05] tracking-[-0.02em] sm:text-5xl">{t(page.heading ?? page.title)}</h1>
            <p className="text-[17px] leading-relaxed text-[#dfe6ff]">{t(page.lead)}</p>
            {page.facts && (
              <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3 border-t border-white/25 pt-4 text-sm">
                {page.facts.map((f) => {
                  const url = f.value.startsWith("https://") ? f.value : null
                  return (
                    <div key={f.label.en} className="flex flex-col gap-0.5">
                      <dt className="text-[#dfe6ff]">{t(f.label)}</dt>
                      <dd className="m-0 font-medium" dir="ltr">
                        {url ? (
                          <a
                            href={url}
                            className="text-white underline underline-offset-2"
                            onClick={(e) => {
                              e.preventDefault()
                              void openExternal(url)
                            }}
                          >
                            {url.replace("https://github.com/", "")}
                          </a>
                        ) : (
                          f.value
                        )}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            )}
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
              {b.items && (
                <ul className="flex list-disc flex-col gap-2 ps-5 leading-relaxed marker:text-muted-foreground">
                  {b.items.map((it) => (
                    <li key={it.en}>{t(it)}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {(prev || next) && (
            <nav className="flex items-center justify-between gap-4 border-t pt-4 text-sm">
              {prev ? (
                <button type="button" onClick={() => setId(prev.id)} className={`flex items-center gap-1.5 ${blue}`}>
                  <ArrowLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
                  {t(stationNav.prev)}: {t(prev.title)}
                </button>
              ) : (
                <span />
              )}
              {next && (
                <button type="button" onClick={() => setId(next.id)} className={`flex items-center gap-1.5 ${blue}`}>
                  {t(stationNav.next)}: {t(next.title)}
                  <ArrowRightIcon className="size-3.5 rtl:rotate-180" aria-hidden />
                </button>
              )}
            </nav>
          )}
        </article>
      </SplitLayout>
    </PageShell>
  )
}
