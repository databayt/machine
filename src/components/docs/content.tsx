"use client"

// docs — the built-in guide: an index of pages (blue links), then the page. Typed data (config.ts), no browser, no fetch.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { PageShell } from "../shell/page"
import { openExternal } from "../web/actions"
import { copy, PAGES } from "./config"
import OrderView from "./order"
import { SplitLayout } from "./layout"

export default function DocsContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [id, setId] = useState<string | null>(null)
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]

  return (
    <PageShell title={t(copy.title)} className="max-w-[1240px]">
      <SplitLayout label={t(copy.guide)} items={PAGES.map((p) => ({ id: p.id, label: t(p.title) }))} active={id === null ? null : page.id} onPick={setId} indexLabel={t(copy.index)} wide>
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
          {page.view === "order" && <OrderView lang={lang} />}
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
        </article>
      </SplitLayout>
    </PageShell>
  )
}
