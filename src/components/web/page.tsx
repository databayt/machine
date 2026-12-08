"use client"

// An in-app page: a website shown live inside the window (Help, Mathematics: kun.databayt.org), a native
// webview over a measured slot, with Back above it. Outside the app there are no webviews: an ordinary link.
import { Suspense, useCallback } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { BackButton } from "../shell/back"
import { useInMachine } from "../shell/content"
import { SHELL_TOP } from "../shell/grid"
import { PageShell } from "../shell/page"
import { webPage, type Rect } from "./actions"
import { copy } from "./config"
import { WebLoading } from "./loading"
import { useNativeSlot } from "./slot"

export default function PageView({ lang, id, url, title }: { lang: Locale; id: string; url: string; title: string }) {
  const inApp = useInMachine()
  if (inApp === null) return <WebLoading />
  if (!inApp)
    return (
      <PageShell title={title}>
        <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          {url}
        </a>
      </PageShell>
    )
  return <Live lang={lang} id={id} url={url} title={title} />
}

function Live({ lang, id, url, title }: { lang: Locale; id: string; url: string; title: string }) {
  const t = tr(lang === "ar")
  const open = useCallback((rect: Rect) => webPage(id, url, rect), [id, url])
  const { slot, failed } = useNativeSlot(open)
  return (
    <section
      aria-label={title}
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col ps-[26px] pe-6 pb-6 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:ps-0 lg:pe-16 lg:pb-16",
        SHELL_TOP,
      )}
    >
      <div className="flex min-h-9 items-center gap-4 pb-3">
        <div className="[&_a]:mb-0">
          <Suspense fallback={null}>
            <BackButton />
          </Suspense>
        </div>
        <p role="status" className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {failed ? t(copy.failed) : ""}
        </p>
      </div>
      <div ref={slot} className="min-h-0 flex-1 bg-background" />
    </section>
  )
}
