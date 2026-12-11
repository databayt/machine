"use client"

// chat — Cite: the small button that appears over text selected in an assistant reply, and the quote chip it leaves in the composer.
// A reply marks its text with `data-cite`; nothing else is selectable for a quote.
import { QuoteIcon, XIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { tr } from "./config"
import { type Cite, tidyQuote } from "./cite-pure"
import { setCite } from "./cite-store"
import { trigger } from "./trigger-config"

interface Shown {
  quote: string
  x: number
  y: number
}

/** The text selected inside one reply (never across two, never in the box or the page around), or null. */
function readSelection(): Shown | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null
  const rootOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest("[data-cite]") ?? null
  const root = rootOf(sel.anchorNode)
  if (!root || root !== rootOf(sel.focusNode)) return null
  const quote = tidyQuote(sel.toString())
  if (!quote) return null
  const r = sel.getRangeAt(0).getBoundingClientRect()
  if (!r.width && !r.height) return null
  return { quote, x: Math.min(Math.max(r.left + r.width / 2, 48), window.innerWidth - 48), y: r.bottom }
}

/** The button over a selection in a reply: a press (not a click, so the selection is kept) puts the quote in the composer. */
export function CiteButton({ isAr }: { isAr: boolean }) {
  const t = tr(isAr)
  const [shown, setShown] = useState<Shown | null>(null)
  useEffect(() => {
    const read = () => setShown(readSelection())
    document.addEventListener("selectionchange", read)
    window.addEventListener("scroll", read, true)
    window.addEventListener("resize", read)
    return () => {
      document.removeEventListener("selectionchange", read)
      window.removeEventListener("scroll", read, true)
      window.removeEventListener("resize", read)
    }
  }, [])
  if (!shown) return null
  return (
    <button
      type="button"
      // mousedown, not click: the selection must stay until the quote is read.
      onMouseDown={(e) => {
        e.preventDefault()
        setCite({ quote: shown.quote, comment: "" })
        window.getSelection()?.removeAllRanges()
        setShown(null)
      }}
      aria-label={t(trigger.citeLabel)}
      style={{ position: "fixed", top: shown.y + 6, left: shown.x, transform: "translateX(-50%)" }}
      className="z-40 flex items-center gap-1.5 rounded-full border border-border/60 bg-background px-3 py-1 text-xs font-medium shadow-[0_4px_16px_-8px_rgb(0_0_0/0.25)] transition-colors hover:bg-muted"
    >
      <QuoteIcon className="size-3.5" aria-hidden />
      {t(trigger.cite)}
    </button>
  )
}

/** The quote waiting above the box, with one line for a note. Enter in the note hands the keyboard back to the box. */
export function CiteChip({ cite, isAr, onComment, onRemove, onDone }: { cite: Cite; isAr: boolean; onComment: (c: string) => void; onRemove: () => void; onDone: () => void }) {
  const t = tr(isAr)
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex px-2 pb-1 pt-1">
      <div className="flex min-w-0 max-w-full flex-1 items-start gap-2 rounded-xl bg-muted/60 p-2 text-xs">
        <QuoteIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p dir="auto" className="line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground">
            {cite.quote}
          </p>
          <input
            value={cite.comment}
            maxLength={200}
            dir="auto"
            placeholder={t(trigger.citeComment)}
            onChange={(e) => onComment(e.target.value)}
            onKeyDown={(e) => {
              // The box's form would send on Enter: here it only ends the note.
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.stopPropagation()
                onDone()
              }
            }}
            className="mt-1 w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground/70"
          />
        </div>
        <button type="button" onClick={onRemove} aria-label={t(trigger.citeRemove)} className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground">
          <XIcon className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  )
}
