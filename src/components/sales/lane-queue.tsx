"use client"

// sales — a lane of the Queue whose records already have a board (tenants, businesses, funding, sponsors, brokers), in the Social
// Queue's pattern: one record per slide, and "config queue" opens the whole board in a dialog that grows out of the card.
import { useState } from "react"

import { Dialog } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { MorphContent, type Origin } from "../social/morph-content"
import { slideCopy } from "./config-queue"
import { SlideRow } from "./slide-row"

/** How many records the tab slides through; the dialog lists all. */
const SLIDES = 12

type Props<T> = {
  /** In the order the board lists them. */
  items: T[]
  keyOf: (item: T) => string
  lang: Locale
  render: (item: T) => React.ReactNode
  /** The dialog has closed: what was typed in the board is dropped. */
  onClosed?: () => void
  /** The whole board, drawn only while the dialog is open. */
  children: React.ReactNode
}

export function LaneQueue<T>({ items, keyOf, lang, render, onClosed, children }: Props<T>) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [manage, setManage] = useState<{ from?: Origin } | null>(null)
  const [closing, setClosing] = useState(false)
  const closed = () => {
    setManage(null)
    setClosing(false)
    onClosed?.()
  }
  return (
    <>
      <SlideRow items={items.slice(0, SLIDES)} keyOf={keyOf} isAr={isAr} label={t(slideCopy.records)} link={t(slideCopy.configQueue)} onLink={(from) => setManage({ from })} render={render} />
      {manage ? (
        <Dialog open onOpenChange={(o) => !o && setClosing(true)}>
          {/* Esc closes the dialog only, not the gear panel behind it (its Esc listener sits on the window). */}
          <MorphContent label={t(slideCopy.records)} closing={closing} onClosed={closed} from={manage.from} width={manage.from?.width ?? 688} contentKey="list" dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
            <div className="min-h-0 flex-1 overflow-y-auto px-14 py-5 font-sans text-sm">{children}</div>
          </MorphContent>
        </Dialog>
      ) : null}
    </>
  )
}
