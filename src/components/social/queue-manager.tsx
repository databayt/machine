"use client"

// social — "config queue": the whole queue as one-line rows in a dialog as wide as the chat input (43rem = max-w-3xl minus lg:px-10; at most 80vh, shrinks to its rows). No filter row: the list is the footer repo's brand (passed
// in), the platform is Settings' business; on top only "select all". Each row shows the words (two lines), then the thumbnail and the tick at the end; a click opens the post's editor (post-dialog:
// text, media, date, pause / resume). A tick selects rows to act on together in the bar: Edit, Spread, Move to date, a single date
// and time, Archive, Delete. The state and ops are use-queue-manager.ts; the rules are queue-manager-pure.ts. No title, no toolbar.
import { useEffect, useState } from "react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { NO_FILTER } from "./queue-manager-pure"
import { QueueManagerBar } from "./queue-manager-bar"
import { QueueRow } from "./queue-row"
import { PostDialog } from "./post-dialog"
import type { QueueItem } from "./types"
import { useQueueManager } from "./use-queue-manager"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"


export function QueueManager({ q, s, isAr, brand, onClose, onEdit }: { q: ReturnType<typeof useQueue>; s: Social; isAr: boolean; brand?: string; onClose: () => void; /** Resolves to a sentence when the post could not be opened for editing. */ onEdit: (item: QueueItem) => Promise<string | null> }) {
  const t = tr(isAr)
  const m = useQueueManager(q, isAr)
  const [openKey, setOpenKey] = useState<string | null>(null)
  // The list is the footer repo's brand only (hogwarts → balqalam), matched as the queue spells it; no brand, every post.
  const want = brand?.toLowerCase()
  const brandKey = want ? (m.all.find((x) => x.brand.toLowerCase() === want)?.brand ?? brand ?? null) : null
  const { setFilter } = m
  useEffect(() => setFilter({ ...NO_FILTER, brand: brandKey }), [setFilter, brandKey])
  const opened = openKey ? (m.all.find((x) => x.key === openKey) ?? null) : null
  return (
    <Dialog open onOpenChange={(o) => !o && !m.busy && onClose()}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()} className="flex max-h-[min(80vh,42rem)] flex-col gap-2 overflow-hidden p-4 sm:max-w-[43rem]">
        <DialogTitle className="sr-only">{t(copy.managerTitle)}</DialogTitle>
        <DialogDescription className="sr-only">{t(copy.queueTab)}</DialogDescription>
        <div className="flex items-center pe-6">
          <button type="button" onClick={m.selectShown} className="text-muted-foreground hover:text-foreground cursor-pointer text-xs underline">
            {t(copy.selectShown)}
          </button>
        </div>
        <ErrorLine error={m.message} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {m.shown.length === 0 ? (
            <Muted>{t(copy.nothingShown)}</Muted>
          ) : (
            <ul aria-label={t(copy.queueTab)} className="flex flex-col">
              {m.shown.map((x) => (
                <QueueRow key={x.key} item={x} isAr={isAr} selected={m.selected.has(x.key)} onToggle={() => m.toggle(x.key)} onOpen={() => setOpenKey(x.key)} stateLabel={t(copy.postStates[x.state])} label={`${t(copy.postStates[x.state])}, ${x.text.slice(0, 40)}`} tickLabel={t(copy.tickRow)} />
              ))}
            </ul>
          )}
        </div>
        {m.chosen.length > 0 ? <QueueManagerBar key={m.chosen.length === 1 ? m.chosen[0]?.key : "many"} m={m} isAr={isAr} onEdit={() => void (m.chosen[0] && onEdit(m.chosen[0]).then((note) => note && m.say(note)))} /> : null}
        {opened ? <PostDialog item={opened} s={s} q={q} isAr={isAr} onClose={() => setOpenKey(null)} /> : null}
      </DialogContent>
    </Dialog>
  )
}
