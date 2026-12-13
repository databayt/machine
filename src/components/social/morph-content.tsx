"use client"

// social — one dialog card that changes shape around its own centre. With `from` (the card it was opened from) it starts as that card:
// same place, same width, same height, then only its top and bottom edges move out; `closing` folds it back onto it. Without `from` it
// grows in height from the middle of the window. It eases to each next width while the old content melts into the new, and the content
// keeps its final size from the start, so nothing jumps or reflows.
import { useEffect, useEffectEvent, useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

// Seconds the card takes to change shape; the content cross-fades inside that time.
const SIZE = 0.42
const EASE = [0.4, 0, 0.2, 1] as const
// Seconds the card takes to take over from the card under it (and to hand back).
const HANDOVER = 0.14

/** The card a dialog grows out of, in window pixels. */
export type Origin = Pick<DOMRect, "top" | "left" | "width" | "height">

export function MorphContent({ from, label, width, contentKey, dir, phone, closing, onClosed, className, children, ...props }: Omit<React.ComponentProps<typeof DialogContent>, "width" | "dir"> & { from?: Origin; /** The dialog's name for a screen reader. */ label: string; width: number; contentKey: string; dir: "rtl" | "ltr"; /** A phone's screen: as tall as the window allows, up to the phone's own, and as wide as that makes it. */ phone?: boolean; /** Play the way back, then call `onClosed`. */ closing: boolean; onClosed: () => void }): React.ReactElement {
  // The queue list, the opened post and the Edit post panel share one height.
  const [view] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  // 844 × 390 points inside the card's 1px edge.
  const h = phone ? Math.min(846, view.h - 32) : Math.min(736, view.h - 128)
  const w = Math.min(phone ? Math.round(((h - 2) * 390) / 844) + 2 : width, view.w - 32)
  // Offsets from the window's centre, where the dialog is placed. Sideways it stays over `from`; up and down it ends as near the
  // middle as it can while still covering `from`, so neither edge ever moves inwards.
  const x = from ? from.left + from.width / 2 - view.w / 2 : 0
  const fromY = from ? from.top + from.height / 2 - view.h / 2 : 0
  const room = Math.max(0, (view.h - h) / 2 - 16)
  const slack = from ? Math.max(0, (h - from.height) / 2) : 0
  const y = from ? Math.min(room, Math.max(-room, Math.min(fromY + slack, Math.max(fromY - slack, 0)))) : 0
  // Margins, not a transform: they step in the same frame as the height, so an edge never drifts.
  const start = { width: w, height: from?.height ?? h * 0.4, marginLeft: x, marginTop: fromY, opacity: 0 }
  const open = { width: w, height: h, marginLeft: x, marginTop: y, opacity: 1 }
  const shape = { duration: SIZE, ease: EASE }
  const fade = from ? { duration: HANDOVER, delay: closing ? SIZE - HANDOVER : 0 } : shape
  // A timer, not onAnimationComplete: that one also fires at once for an animation the new target replaces.
  const closed = useEffectEvent(onClosed)
  useEffect(() => {
    if (!closing) return
    // A little over the animation, which starts a frame or two late.
    const id = window.setTimeout(() => closed(), SIZE * 1000 + 80)
    return () => window.clearTimeout(id)
  }, [closing])
  return (
    <DialogContent asChild overlayClassName={cn("transition-opacity duration-500", closing && "opacity-0")} className={cn("block max-w-none overflow-hidden p-0 sm:max-w-none data-[state=open]:animate-none", from && "rounded-[30px]")} {...props}>
      <motion.div dir={dir} data-morph-dialog={closing ? "closing" : "open"} initial={start} animate={closing ? start : open} transition={{ ...shape, opacity: fade }}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <DialogDescription className="sr-only">{label}</DialogDescription>
        <MotionConfig reducedMotion="user">
          {/* The first content comes in with the card itself; only a change of content cross-fades. */}
          <AnimatePresence initial={!from}>
            {/* Centred on both axes, so the card opens over it evenly from the middle. */}
            <motion.div key={contentKey} data-morph initial={{ opacity: 0 }} animate={{ opacity: closing && !from ? 0 : 1 }} exit={{ opacity: 0, pointerEvents: "none" }} transition={{ duration: SIZE, ease: EASE }} style={{ width: w - 2, height: h - 2, marginLeft: -(w - 2) / 2, marginTop: -(h - 2) / 2 }} className={cn("no-scrollbar absolute top-1/2 left-1/2 flex flex-col overflow-y-auto", className)}>
              {children}
            </motion.div>
          </AnimatePresence>
        </MotionConfig>
      </motion.div>
    </DialogContent>
  )
}
