"use client"

// `/notifications/` — the bell's page: what needs you (the setup doctor, health, an update), then the
// inbox (notes, jobs and nudges sent to this login; opening the page marks them read) and finished pool
// jobs, newest first.
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { ago } from "../registry/format"
import { copy as menuCopy } from "../menu/config"
import { getHealth, getMessages } from "../network/actions"
import { poolJobs } from "../pool/actions"
import { readinessState } from "../setup/actions"
import { useInMachine } from "../shell/content"
import { AppScreen } from "../template/app-screen"
import { updateTrouble } from "../health/state-pure"
import { useUpdateCheck } from "../health/use-check"
import { NotificationsSkeleton } from "./loading"
import { buildFeed, type Note, type Tone } from "./pure"

const words = {
  empty: { en: "You're all caught up.", ar: "لا جديد. كل شيء على ما يرام." },
  inboxOff: { en: "Messages appear once this computer is connected to kun.", ar: "تظهر الرسائل بعد ربط هذا الجهاز بـ كن." },
}

const DOT: Record<Tone, string> = { info: "bg-sky-500", warn: "bg-amber-500", bad: "bg-red-500" }

export default function Notifications({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const { update, status } = useUpdateCheck()
  const trouble = useMemo(() => updateTrouble(update, status), [update, status])
  const [feed, setFeed] = useState<Note[] | null>(null)
  const [inboxOff, setInboxOff] = useState(false)

  useEffect(() => {
    if (!inApp) return
    let live = true
    void Promise.all([
      getMessages().catch(() => null),
      readinessState().catch(() => null),
      getHealth().catch(() => null),
      poolJobs().catch(() => null),
    ]).then(([inbox, state, health, jobs]) => {
      if (!live) return
      setInboxOff(inbox === null)
      setFeed(
        buildFeed({
          isAr,
          messages: inbox?.messages ?? [],
          gate: state?.gate ?? null,
          health,
          trouble,
          jobs: jobs?.mine ?? [],
        }),
      )
    })
    return () => {
      live = false
    }
  }, [inApp, isAr, trouble])

  return (
    <AppScreen lang={lang} title={t(menuCopy.notifications)} className="max-w-3xl gap-4" inApp={inApp} data={feed} error={null} loading={<NotificationsSkeleton />}>
      {(items) => {
        const now = Date.now()
        return (
          <>
            {items.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t(words.empty)}</p>
            ) : (
              <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
                {items.map((n) => {
                  const body = (
                    <>
                      <span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", n.unread ? DOT[n.tone] : "bg-transparent")} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={cn("truncate", n.unread ? "font-semibold" : "font-medium")}>
                          <bdi>{n.title}</bdi>
                        </span>
                        {n.detail && <span className="text-muted-foreground line-clamp-3 whitespace-pre-wrap text-sm">{n.detail}</span>}
                      </span>
                      {n.at && <span className="text-muted-foreground shrink-0 text-xs">{ago(n.at, now, lang)}</span>}
                    </>
                  )
                  const row = "flex min-w-0 items-start gap-3 px-4 py-3.5"
                  return (
                    <li key={n.id}>
                      {n.href ? (
                        <Link href={`/${lang}${n.href}`} className={cn(row, "hover:bg-muted/50 transition-colors")}>
                          {body}
                        </Link>
                      ) : (
                        <div className={row}>{body}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {inboxOff && <p className="text-muted-foreground text-xs">{t(words.inboxOff)}</p>}
          </>
        )
      }}
    </AppScreen>
  )
}
