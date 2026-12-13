"use client"

// sales — the clone's message bubble (hogwarts messaging/mobile: message-bubble, bubble-tail) and its glyphs. `own` is the
// sender's side of the same message: green, at the other edge, with its ticks.
import { useLayoutEffect, type HTMLAttributes, type ReactNode, type RefObject } from "react"

import { cn } from "@/lib/utils"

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
      const lines = new Map<number, [number, number]>()
      for (const r of range.getClientRects()) {
        if (!r.width) continue
        const key = Math.round(r.top)
        const line = lines.get(key)
        lines.set(key, line ? [Math.min(line[0], r.left), Math.max(line[1], r.right)] : [r.left, r.right])
      }
      let widest = 0
      for (const [l, r] of lines.values()) widest = Math.max(widest, r - l)
      if (widest) el.style.width = `${Math.ceil(widest)}px`
    }
    fit()
    let live = true
    void document.fonts?.ready.then(() => live && fit())
    return () => {
      live = false
    }
  }, [ref, of])
}

/** One of the clone's glyphs, in the text's colour. */
export function Icon({ name, className }: { name: string; className: string }) {
  const url = `url(/icons/whatsapp/ic-wa-${name}.svg)`
  return <span aria-hidden className={cn("inline-block shrink-0 bg-current", className)} style={{ WebkitMaskImage: url, maskImage: url, WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskPosition: "center", maskPosition: "center" }} />
}

type Props = HTMLAttributes<HTMLDivElement> & { textRef: RefObject<HTMLParagraphElement | null>; time: string; own?: boolean; edited?: string; children: ReactNode }

export function WaBubble({ textRef, time, own = false, edited, className, children, ...rest }: Props) {
  useHugLongestLine(textRef, children)
  return (
    <div
      {...rest}
      className={cn(
        "relative flex max-w-[283px] min-w-[64px] flex-col items-start gap-[3px] rounded-[20px] border-[0.33px] border-black/[0.06] px-[12px] pt-[7px] pb-[6px] text-[#0a0a0a] dark:border-black/20 dark:text-[#e9edef]",
        own ? "rounded-ee-[4px] bg-[#d9fdd3] dark:bg-[#005c4b]" : "rounded-es-[4px] bg-white dark:bg-[#202c33]",
        className,
      )}
    >
      {/* One concave sweep from the bubble's edge down to the tip; the path points right, so each side and direction states its own flip. */}
      <svg aria-hidden viewBox="0 0 13.4 18" width="15" height="18" className={cn("pointer-events-none absolute bottom-0", own ? "-end-[7.5px] text-[#d9fdd3] rtl:scale-x-[-1] dark:text-[#005c4b]" : "-start-[7.5px] scale-x-[-1] text-white rtl:scale-x-100 dark:text-[#202c33]")}>
        <path d="M0 0H7.5C7.5 7 9.2 13.2 13.1 16.9C13.5 17.3 13.3 18 12.7 18H0Z" fill="currentColor" />
      </svg>
      <p ref={textRef} dir="auto" className="max-w-[259px] text-[17px] leading-[24px] tracking-[-0.2px] break-words whitespace-pre-wrap select-none">
        {children}
      </p>
      <span className="flex h-[15px] items-center gap-[4px] self-end text-[11.5px] leading-none text-black/50 tabular-nums dark:text-[#e9edef]/50">
        {edited ? <span>{edited}</span> : null}
        <bdi>{time}</bdi>
        {own ? <Icon name="check-read-19" className="h-[12px] w-[17px] text-[#53bdeb]" /> : null}
      </span>
    </div>
  )
}
