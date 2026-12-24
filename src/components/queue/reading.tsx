"use client"

// queue — one email as an email reads: the recipient's face, subject, To and From, then the words.
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { initialOf } from "../meeting/pure"
import { READER } from "../messages/styles"
import { whenShort } from "../messages/words"
import type { EmailQueueRow } from "../sales/email-queue-types"
import { copy, FROM } from "./config"

export function Reading({ row, lang }: { row: EmailQueueRow; lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <article className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", READER.pad)}>
      <header className={cn("flex items-start", READER.gap)}>
        <span aria-hidden className={cn("bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-full text-base font-semibold", READER.avatar)}>
          {initialOf(row.name || row.to)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-bold" dir="auto">
            <bdi>{row.name || row.to}</bdi>
          </span>
          <h2 className="text-sm font-medium break-words" dir="auto">
            {row.subject}
          </h2>
          <p className="text-muted-foreground text-xs break-words" dir="auto">
            <span className="font-medium">{t(copy.to)}:</span> <bdi>{row.to}</bdi>
          </p>
          <p className="text-muted-foreground text-xs break-words" dir="auto">
            <span className="font-medium">{t(copy.from)}:</span> <bdi>{FROM}</bdi>
          </p>
        </div>
        {row.sentAt && <span className="text-muted-foreground shrink-0 text-end text-xs">{whenShort(row.sentAt, Date.now(), lang)}</span>}
      </header>
      {row.note && (
        <p className="text-muted-foreground bg-muted/50 mt-4 rounded-md px-3 py-2 text-xs" dir="auto">
          {row.note}
        </p>
      )}
      <p className="mt-5 text-sm leading-relaxed break-words whitespace-pre-wrap" dir="auto">
        {row.body}
      </p>
    </article>
  )
}
