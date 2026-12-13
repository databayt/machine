"use client"

// social — one dialog card that changes shape around its own centre: it opens at its final width and grows in height, up and down from
// the middle of the window, eases to each next width while the old content melts into the new, and folds back the same way when `closing`. The centre
// never moves and the content keeps its final size from the start, so nothing jumps or reflows.
import { useEffect, useEffectEvent, useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

// Seconds the card takes to change shape; the content cross-fades inside that time.
const SIZE = 0.42
const EASE = [0.4, 0, 0.2, 1] as const

export function MorphContent({ label, width, contentKey, dir, closing, onClosed, className, children, ...props }: Omit<React.ComponentProps<typeof DialogContent>, "width" | "dir"> & { /** The dialog's name for a screen reader. */ label: string; width: number; contentKey: string; dir: "rtl" | "ltr"; /** Play the way back, then call `onClosed`. */ closing: boolean; onClosed: () => void }): React.ReactElement {
  // The queue list, the opened post and the Edit post panel share one height.
  const [view] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const w = Math.min(width, view.w - 32)
  const h = Math.min(736, view.h - 128)
  const small = { width: w, height: h * 0.4, opacity: 0 }
  // A timer, not onAnimationComplete: that one also fires at once for an animation the new target replaces.
  const closed = useEffectEvent(onClosed)
  useEffect(() => {
    if (!closing) return
    // A little over the animation, which starts a frame or two late.
    const id = window.setTimeout(() => closed(), SIZE * 1000 + 80)
    return () => window.clearTimeout(id)
  }, [closing])
  return (
    <DialogContent asChild overlayClassName={cn("transition-opacity duration-500", closing && "opacity-0")} className="block max-w-none overflow-hidden p-0 sm:max-w-none data-[state=open]:animate-none" {...props}>
      <motion.div dir={dir} initial={small} animate={closing ? small : { width: w, height: h, opacity: 1 }} transition={{ duration: SIZE, ease: EASE }}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <DialogDescription className="sr-only">{label}</DialogDescription>
        <MotionConfig reducedMotion="user">
          <AnimatePresence>
            {/* Centred on both axes, so the card opens over it evenly from the middle. */}
            <motion.div key={contentKey} data-morph initial={{ opacity: 0 }} animate={{ opacity: closing ? 0 : 1 }} exit={{ opacity: 0, pointerEvents: "none" }} transition={{ duration: SIZE, ease: EASE }} style={{ width: w - 2, height: h - 2, marginLeft: -(w - 2) / 2, marginTop: -(h - 2) / 2 }} className={cn("no-scrollbar absolute top-1/2 left-1/2 flex flex-col overflow-y-auto", className)}>
              {children}
            </motion.div>
          </AnimatePresence>
        </MotionConfig>
      </motion.div>
    </DialogContent>
  )
}
