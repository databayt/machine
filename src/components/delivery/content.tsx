"use client"

// delivery — the Delivery view: per repo, whether main is green or red and a few delivery numbers, read from kun.
// Show only: it blocks nothing and runs nothing. Rust sorts (red first, then by name) and works out how long main has been red.
import { useCallback, useEffect, useRef, useState } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import type { Locale } from "@/components/local/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { tr } from "../chat/config"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell, Section } from "../shell/page"
import { deliveryReport } from "./actions"
import { copy, REFRESH_MS } from "./config"
import { RepoCard } from "./repo-card"
import type { DeliveryView } from "./types"

/** `undefined` while the first answer is coming, null when it could not be read (or is not served yet). */
type Answer = DeliveryView | null | undefined

function Outline() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-background flex flex-col gap-3 rounded-2xl p-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  )
}

export default function DeliveryContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [answer, setAnswer] = useState<Answer>(undefined)
  const busy = useRef(false)

  const load = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      setAnswer(await deliveryReport())
    } finally {
      busy.current = false
    }
  }, [])

  useEffect(() => {
    if (inApp) void load()
  }, [inApp, load])
  useVisibleInterval(() => void load(), inApp ? REFRESH_MS : null)

  const title = t(copy.title)
  if (inApp === null)
    return (
      <PageShell title={title}>
        <Outline />
      </PageShell>
    )
  if (!inApp)
    return (
      <PageShell title={title}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  return (
    <PageShell title={title}>
      <Section title={title}>
        {answer === undefined ? (
          <Outline />
        ) : answer === null ? (
          <p className="text-muted-foreground text-sm">{t(copy.unavailable)}</p>
        ) : answer.repos.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t(copy.none)}</p>
        ) : (
          <>
            {answer.red > 0 && (
              <p className="text-destructive text-sm">
                <span dir="ltr" className="tabular-nums">{answer.red}</span> {t(copy.redCount)}
              </p>
            )}
            <ul className="flex flex-col gap-3">
              {answer.repos.map((r) => (
                <RepoCard key={r.repo} row={r} isAr={isAr} days={answer.windowDays} />
              ))}
            </ul>
          </>
        )}
      </Section>
    </PageShell>
  )
}
