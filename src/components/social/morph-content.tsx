"use client"

// social — one dialog card that changes shape: it grows out of the composer card when it opens, eases to each next width while the old
// content cross-fades into the new, and shrinks back into the composer when `closing`. The content keeps its final size from the start,
// so nothing reflows mid-way.
import { useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import { DialogContent } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

// A quick start and a long, soft landing.
const EASE = { duration: 0.45, ease: [0.32, 0.72, 0, 1] } as const

const composerBox = (): DOMRect | undefined => document.querySelector("[data-composer]")?.getBoundingClientRect()
/** The card lying exactly on the composer (the dialog is centred in the window, so `y` is measured from its middle). */
const onComposer = (r: DOMRect) => ({ width: r.width, height: r.height, y: r.top + r.height / 2 - window.innerHeight / 2, borderRadius: 30 })

export function MorphContent({ width, contentKey, dir, closing, onClosed, className, children, ...props }: Omit<React.ComponentProps<typeof DialogContent>, "width" | "dir"> & { width: number; contentKey: string; dir: "rtl" | "ltr"; /** Play the way back, then call `onClosed`. */ closing: boolean; onClosed: () => void }): React.ReactElement {
  // Where the card starts from: the composer, as it was when the dialog opened.
  const [from] = useState(composerBox)
  // The queue list, the opened post and the Edit post panel share one height.
  const w = Math.min(width, window.innerWidth - 32)
  const h = Math.min(736, window.innerHeight - 128)
  // The composer is read again on the way back: it may have changed size meanwhile.
  const back = closing ? composerBox() : undefined
  return (
    <DialogContent asChild overlayClassName={cn("transition-opacity duration-500", closing && "opacity-0")} className="block max-w-none overflow-hidden p-0 sm:max-w-none data-[state=open]:animate-none" {...props}>
      <motion.div
        dir={dir}
        initial={from ? { ...onComposer(from), opacity: 0 } : { opacity: 0 }}
        animate={closing ? { ...(back ? onComposer(back) : {}), opacity: 0 } : { width: w, height: h, y: 0, borderRadius: 16, opacity: 1 }}
        transition={{ ...EASE, opacity: closing ? { duration: 0.2, delay: 0.25 } : { duration: 0.15 } }}
        onAnimationComplete={() => closing && onClosed()}
      >
        <MotionConfig reducedMotion="user">
          <AnimatePresence>
            <motion.div key={contentKey} data-morph initial={{ opacity: 0 }} animate={closing ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 1, transition: { duration: 0.3, delay: 0.12, ease: "easeOut" } }} exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.15, ease: "easeIn" } }} style={{ width: w - 2, height: h - 2, marginLeft: -(w - 2) / 2 }} className={cn("no-scrollbar absolute top-0 left-1/2 flex flex-col overflow-y-auto", className)}>
              {children}
            </motion.div>
          </AnimatePresence>
        </MotionConfig>
      </motion.div>
    </DialogContent>
  )
}
