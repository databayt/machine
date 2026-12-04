"use client"

// docs — the built-in guide: an index of pages (blue links), then the page. Typed data (config.ts), no browser, no fetch.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { PageShell } from "../shell/page"
import { copy, PAGES } from "./config"
import OrderView from "./order"
import { SplitLayout } from "./layout"

export default function DocsContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [id, setId] = useState<string | null>(null)
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]

  return (
    <PageShell title={t(copy.title)} className="max-w-5xl">
      <SplitLayout label={t(copy.guide)} items={PAGES.map((p) => ({ id: p.id, label: t(p.title) }))} active={id === null ? null : page.id} onPick={setId} indexLabel={t(copy.index)}>
        <article className="flex flex-col gap-6">
          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{t(page.title)}</h1>
            <p className="text-muted-foreground">{t(page.lead)}</p>
          </header>
          {page.view === "order" && <OrderView lang={lang} />}
          {page.blocks.map((b, i) => (
            <section key={i} className="flex flex-col gap-3">
              {b.head && <h2 className="text-sm text-muted-foreground">{t(b.head)}</h2>}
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
