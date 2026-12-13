"use client"

// social — "config queue": the whole queue as one-line rows in a dialog as wide as the chat input (43rem = max-w-3xl minus lg:px-10; at most 80vh, shrinks to its rows). One line of selects on top
// (platform, brand, state, type). Each row shows the media first, then the words; a click opens the post's editor (post-dialog:
// text, media, date, pause / resume). A tick selects rows to act on together in the bar: Edit, Spread, Move to date, a single date
// and time, Archive, Delete. The state and ops are use-queue-manager.ts; the rules are queue-manager-pure.ts. No title, no toolbar.
import { useState, type ComponentType } from "react"
import { BoxIcon, CircleDashedIcon, ShapesIcon, Share2Icon } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { copy } from "./config"
import { distinct, isFiltered, NO_FILTER, type Filter, type PostType } from "./queue-manager-pure"
import { QueueManagerBar } from "./queue-manager-bar"
import { QueueRow } from "./queue-row"
import { PostDialog } from "./post-dialog"
import { labelOf } from "./pure"
import type { QueueItem, QueueState } from "./types"
import { useQueueManager } from "./use-queue-manager"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"

const STATES: QueueState[] = ["waiting", "scheduled", "paused", "sending", "failed", "published"]

export function QueueManager({ q, s, isAr, onClose, onEdit }: { q: ReturnType<typeof useQueue>; s: Social; isAr: boolean; onClose: () => void; /** Resolves to a sentence when the post could not be opened for editing. */ onEdit: (item: QueueItem) => Promise<string | null> }) {
  const t = tr(isAr)
  const m = useQueueManager(q, isAr)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const set = (f: Partial<Filter>) => m.setFilter((cur) => ({ ...cur, ...f }))
  const channels = distinct(m.all, (x) => x.channel)
  const brands = distinct(m.all, (x) => x.brand)
  const opened = openKey ? (m.all.find((x) => x.key === openKey) ?? null) : null
  // Each select is an outline icon and its value, no border, like the composer's chips; the name lives in the icon's title and aria-label.
  const pick = <T extends string>(Icon: ComponentType<{ className?: string }>, label: string, value: T | null, options: { id: T; text: string }[], on: (v: T | null) => void) => (
    <div title={label} className="relative">
      <Icon className="text-muted-foreground pointer-events-none absolute start-2 top-1/2 z-10 size-4 -translate-y-1/2" aria-hidden />
      <NativeSelect size="sm" aria-label={label} value={value ?? ""} onChange={(e) => on((e.target.value || null) as T | null)} className="hover:bg-muted/60 rounded-md [&_select]:cursor-pointer [&_select]:border-0 [&_select]:bg-transparent [&_select]:ps-8 [&_select]:shadow-none">
        <NativeSelectOption value="">{t(copy.allOf)}</NativeSelectOption>
        {options.map((o) => (
          <NativeSelectOption key={o.id} value={o.id}>
            {o.text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
  return (
    <Dialog open onOpenChange={(o) => !o && !m.busy && onClose()}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()} className="flex max-h-[min(80vh,42rem)] flex-col gap-2 overflow-hidden p-4 sm:max-w-[43rem]">
        <DialogTitle className="sr-only">{t(copy.managerTitle)}</DialogTitle>
        <DialogDescription className="sr-only">{t(copy.queueTab)}</DialogDescription>
        <div className="flex flex-wrap items-center gap-1 pe-6">
          {pick(Share2Icon, t(copy.fPlatform), m.filter.channel, channels.map((c) => ({ id: c, text: labelOf(s.config?.channels ?? [], c, isAr) })), (v) => set({ channel: v }))}
          {brands.length > 1 ? pick(BoxIcon, t(copy.fBrand), m.filter.brand, brands.map((b) => ({ id: b, text: labelOf(s.config?.products ?? [], b, isAr) })), (v) => set({ brand: v })) : null}
          {pick(CircleDashedIcon, t(copy.fState), m.filter.state, STATES.filter((x) => m.all.some((i) => i.state === x)).map((x) => ({ id: x, text: t(copy.postStates[x]) })), (v) => set({ state: v }))}
          {pick<PostType>(ShapesIcon, t(copy.fType), m.filter.type, (["image", "video", "text"] as const).map((x) => ({ id: x, text: t(copy.types[x]) })), (v) => set({ type: v }))}
          {isFiltered(m.filter) ? (
            <button type="button" onClick={() => m.setFilter(NO_FILTER)} className="text-muted-foreground hover:text-foreground cursor-pointer text-xs underline">
              {t(copy.clearSel)}
            </button>
          ) : null}
          <button type="button" onClick={m.selectShown} className="text-muted-foreground hover:text-foreground ms-auto cursor-pointer text-xs underline">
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
