"use client"

// sales — our message as the sender's iPhone shows it: the clone's outgoing bubble (hogwarts messaging/mobile:
// message-bubble, bubble-tail), at the size and colours of the phone's screenshots.
import { useLayoutEffect, type HTMLAttributes, type ReactNode, type RefObject } from "react"

import { cn } from "@/lib/utils"

import { DoubleCheck } from "./wa-icons"

/** One line of the 17/24 body; anything taller has wrapped. */
const LINE_PX = 24

/** iOS hugs a wrapped message's longest line; CSS keeps the width it wrapped at, so it is measured (as hogwarts does). */
function useHugLongestLine(ref: RefObject<HTMLParagraphElement | null>, of: ReactNode) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.width = ""
      if (el.offsetHeight <= LINE_PX * 1.5) return
      const range = document.createRange()
      range.selectNodeContents(el)
      // Screen pixels; the phone may be drawn scaled.
      const scale = el.getBoundingClientRect().width / el.offsetWidth || 1
      const lines = new Map<number, [number, number]>()
      for (const r of range.getClientRects()) {
        if (!r.width) continue
        const key = Math.round(r.top)
        const line = lines.get(key)
        lines.set(key, line ? [Math.min(line[0], r.left), Math.max(line[1], r.right)] : [r.left, r.right])
      }
      let widest = 0
      for (const [l, r] of lines.values()) widest = Math.max(widest, r - l)
      if (widest) el.style.width = `${Math.ceil(widest / scale)}px`
    }
    fit()
    let live = true
    void document.fonts?.ready.then(() => live && fit())
    return () => {
      live = false
    }
  }, [ref, of])
}

type Props = HTMLAttributes<HTMLDivElement> & { textRef: RefObject<HTMLParagraphElement | null>; time: string; edited?: boolean; children: ReactNode }

export function WaBubble({ textRef, time, edited, className, children, ...rest }: Props) {
  useHugLongestLine(textRef, children)
  return (
    <div {...rest} className={cn("relative flex max-w-[284px] min-w-[84px] flex-col rounded-[19px] rounded-br-[6px] bg-[#d9fcd3] px-[12px] pt-[7px] pb-[3px] text-[#0a0a0a] dark:bg-[#005c4b] dark:text-[#e9edef]", className)}>
      {/* One concave sweep from the bubble's edge down to the tip. */}
      <svg aria-hidden viewBox="0 0 13.4 18" width="13" height="17" className="pointer-events-none absolute -right-[6px] bottom-0 text-[#d9fcd3] dark:text-[#005c4b]">
        <path d="M0 0H7.5C7.5 7 9.2 13.2 13.1 16.9C13.5 17.3 13.3 18 12.7 18H0Z" fill="currentColor" />
      </svg>
      <p ref={textRef} dir="auto" className="max-w-[260px] self-start text-[17px] leading-[24px] tracking-[-0.2px] break-words whitespace-pre-wrap select-none [&_span[dir=ltr]]:text-[#1b8755]! [&:dir(rtl)]:self-end dark:[&_span[dir=ltr]]:text-[#7fdba0]!">
        {children}
      </p>
      <span className="mt-[3px] flex h-[18px] items-center gap-[4px] self-end text-[12px] leading-none text-[#0a0a0a]/55 tabular-nums dark:text-[#e9edef]/60">
        {edited ? <span>Edited</span> : null}
        <bdi>{time}</bdi>
        <DoubleCheck className="h-[11px] w-[17px]" />
      </span>
    </div>
  )
}
