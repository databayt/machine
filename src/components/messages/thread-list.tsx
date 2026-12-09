"use client"

// The other messages of the open message's conversation, newest first, each a row that opens it.
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { copy } from "./config"
import type { MailSummary } from "./types"
import { whenShort, who } from "./words"

export function ThreadList({ lang, others, now, onOpen }: { lang: Locale; others: MailSummary[]; now: number; onOpen: (uid: number) => void }) {
  const t = tr(lang === "ar")
  if (others.length === 0) return null
  return (
    <section aria-label={t(copy.messagesInThread)} className="flex shrink-0 flex-col gap-1">
      <h3 className="text-muted-foreground text-sm font-medium">{t(copy.messagesInThread)}</h3>
      <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
        {others.map((m) => (
          <li key={m.uid}>
            <button
              type="button"
              onClick={() => onOpen(m.uid)}
              className="hover:bg-muted/50 flex w-full min-w-0 items-center gap-3 px-4 py-2.5 text-start text-sm transition-colors"
            >
              <span className="min-w-0 flex-1 truncate" dir="auto">
                <bdi>{who(m.from, t(copy.unknownSender))}</bdi> · {m.snippet || m.subject}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">{whenShort(m.date, now, lang)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
