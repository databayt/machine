"use client"

// social — one dialog card that changes shape: it grows out of the composer card when it opens, then eases to each next width while the
// old content fades out and the new one fades in. The content keeps its final size from the start, so nothing reflows mid-way.
import { useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import { DialogContent } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const EASE = { duration: 0.4, ease: "easeInOut" } as const
const FADE = { duration: 0.18, ease: "easeInOut" } as const

export function MorphContent({ width, contentKey, dir, className, children, ...props }: Omit<React.ComponentProps<typeof DialogContent>, "width" | "dir"> & { width: number; contentKey: string; dir: "rtl" | "ltr" }): React.ReactElement {
  // Where the card starts from: the composer, as it was when the dialog opened.
  const [from] = useState(() => document.querySelector("[data-composer]")?.getBoundingClientRect())
  // The queue list, the opened post and the Edit post panel share one height.
  const w = Math.min(width, window.innerWidth - 32)
  const h = Math.min(736, window.innerHeight - 128)
  return (
    <DialogContent asChild className="block max-w-none overflow-hidden p-0 sm:max-w-none data-[state=open]:animate-none" {...props}>
      <motion.div dir={dir} initial={from ? { width: from.width, height: from.height, y: from.top + from.height / 2 - window.innerHeight / 2 } : false} animate={{ width: w, height: h, y: 0 }} transition={EASE}>
        <MotionConfig reducedMotion="user">
          <AnimatePresence mode="wait">
            <motion.div key={contentKey} data-morph initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={FADE} style={{ width: w - 2, height: h - 2, marginLeft: -(w - 2) / 2 }} className={cn("no-scrollbar absolute top-0 left-1/2 flex flex-col overflow-y-auto", className)}>
              {children}
            </motion.div>
          </AnimatePresence>
        </MotionConfig>
      </motion.div>
    </DialogContent>
  )
}
