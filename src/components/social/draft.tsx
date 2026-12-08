"use client"

// social — Draft: the asks still waiting for an answer, and the answered drafts as cards; a card opens the post dialog. There is
// no text box here: a draft is asked for in the chat box (or from a calendar slot), and changed with "Change with Kun".
import { useState } from "react"

import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { PostCard } from "./post-card"
import { PostDialog } from "./post-dialog"
import { Num } from "./parts"
import { markOf, productOf, whenText } from "./pure"
import { usePending } from "./use-pending"
import { useQueue } from "./use-queue"
import type { Social } from "./use-social"

export function DraftView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const q = useQueue(true)
  const failed = usePending(s, isAr, () => void q.reload())
  const [open, setOpen] = useState<string | null>(null)
  const waiting = q.items.filter((x) => x.state === "waiting")
  const opened = open ? q.items.find((x) => x.key === open) : null
  if (!s.config) return null
  return (
    <div className="flex flex-col gap-3">
      <ErrorLine error={failed ?? q.error} />
      {s.pending.map((p) => (
        <p key={p.id} className="flex items-center gap-2 text-sm">
          <span className="bg-amber-500/15 text-amber-700 dark:text-amber-400 rounded-full px-2 py-0.5 text-xs">{t(copy.pendingLine)}</span>
          <span dir="auto" className="text-muted-foreground min-w-0 flex-1 truncate">
            {p.turn > 1 ? <Num>v{p.turn} </Num> : null}
            {p.brief}
          </span>
        </p>
      ))}
      {q.loaded && !q.error && waiting.length === 0 && s.pending.length === 0 ? <Muted>{t(copy.noDrafts)}</Muted> : null}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">
        {waiting.map((x) => {
          const product = productOf(s.config, x.brand)
          return (
            <li key={x.key}>
              <div role="button" tabIndex={0} aria-label={t(copy.openPost)} onClick={() => setOpen(x.key)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen(x.key))} className="cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
                <PostCard mark={markOf(product)} name={product ? (isAr ? product.label.ar : product.label.en) : x.brand} when={x.when ? whenText(x.when, isAr) : t(copy.noDate)} channel={null} text={x.text} media={x.mediaUrls} isAr={isAr} active={false} mediaClass="h-36" />
              </div>
            </li>
          )
        })}
      </ul>
      {opened ? <PostDialog item={opened} s={s} q={q} isAr={isAr} onClose={() => setOpen(null)} /> : null}
    </div>
  )
}
