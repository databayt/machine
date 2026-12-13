"use client"

// social — the composer card itself seems to grow into a dialog. A change happens in three beats: the old words and controls vanish, the
// empty card resizes, the new ones come in (mounted only then, so a long list never stalls the resize). `closing` plays it back into the
// composer. The composer is hidden meanwhile and a copy of it (the ghost) does its vanishing and returning.
import { useCallback, useEffect, useEffectEvent, useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

// Seconds: what leaves takes OUT, the card then takes SIZE, what arrives takes IN.
const OUT = 0.14
const SIZE = 0.42
const IN = 0.22
const EASE = [0.4, 0, 0.2, 1] as const

const composer = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-composer]")
/** The card lying exactly on the composer (the dialog is centred in the window, so `x` and `y` are measured from its middle). */
const onComposer = (r: DOMRect) => ({ width: r.width, height: r.height, x: r.left + r.width / 2 - window.innerWidth / 2, y: r.top + r.height / 2 - window.innerHeight / 2, borderRadius: 30 })

/** The composer as it is when the dialog opens: where it lies, and a still copy of what it shows. */
function capture() {
  const el = composer()
  if (!el) return null
  const rect = el.getBoundingClientRect()
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.removeAttribute("data-composer")
  ghost.inert = true
  ghost.dir = getComputedStyle(el).direction
  Object.assign(ghost.style, { width: `${rect.width}px`, height: `${rect.height}px`, margin: "0", borderColor: "transparent", boxShadow: "none" })
  return { el, rect, ghost }
}

export function MorphContent({ label, width, contentKey, dir, closing, onClosed, className, children, ...props }: Omit<React.ComponentProps<typeof DialogContent>, "width" | "dir"> & { /** The dialog's name for a screen reader; always there, also while the card resizes. */ label: string; width: number; contentKey: string; dir: "rtl" | "ltr"; /** Play the way back, then call `onClosed`. */ closing: boolean; onClosed: () => void }): React.ReactElement {
  const [from] = useState(capture)
  // The queue list, the opened post and the Edit post panel share one height.
  const w = Math.min(width, window.innerWidth - 32)
  const h = Math.min(736, window.innerHeight - 128)
  // The composer is read again on the way back: it may have changed size meanwhile.
  const back = closing ? composer()?.getBoundingClientRect() : undefined
  // The content that may show: none while the card is on its way to it.
  const [shown, setShown] = useState<string | null>(null)
  useEffect(() => {
    const id = window.setTimeout(() => setShown(contentKey), (OUT + SIZE) * 1000)
    return () => window.clearTimeout(id)
  }, [contentKey])
  // A timer, not onAnimationComplete: that one also fires at once for an animation the new target replaces.
  const closed = useEffectEvent(onClosed)
  useEffect(() => {
    if (!closing) return
    // A little over the animation, which starts a frame or two late.
    const id = window.setTimeout(() => closed(), (OUT + SIZE) * 1000 + 80)
    return () => window.clearTimeout(id)
  }, [closing])
  useEffect(() => {
    if (!from) return
    from.el.style.visibility = "hidden"
    return () => void (from.el.style.visibility = "")
  }, [from])
  const hold = useCallback((node: HTMLDivElement | null) => void (node && from && node.replaceChildren(from.ghost)), [from])
  return (
    <DialogContent asChild overlayClassName={cn("transition-opacity duration-500", closing && "opacity-0")} className="block max-w-none overflow-hidden p-0 sm:max-w-none data-[state=open]:animate-none" {...props}>
      <motion.div
        dir={dir}
        initial={from ? onComposer(from.rect) : { opacity: 0 }}
        animate={closing ? (back ? onComposer(back) : { opacity: 0 }) : { width: w, height: h, x: 0, y: 0, borderRadius: 16, opacity: 1 }}
        transition={{ duration: SIZE, delay: OUT, ease: EASE }}
      >
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <DialogDescription className="sr-only">{label}</DialogDescription>
        <MotionConfig reducedMotion="user">
          {from ? <motion.div ref={hold} aria-hidden className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2" initial={{ opacity: 1 }} animate={{ opacity: closing ? 1 : 0 }} transition={closing ? { duration: IN, delay: OUT + SIZE - IN } : { duration: OUT }} /> : null}
          <AnimatePresence>
            {shown === contentKey && !closing ? (
              <motion.div key={contentKey} data-morph initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: IN, ease: "easeOut" } }} exit={{ opacity: 0, pointerEvents: "none", transition: { duration: OUT, ease: "easeIn" } }} style={{ width: w - 2, height: h - 2, marginLeft: -(w - 2) / 2 }} className={cn("no-scrollbar absolute top-0 left-1/2 flex flex-col overflow-y-auto", className)}>
                {children}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </MotionConfig>
      </motion.div>
    </DialogContent>
  )
}
