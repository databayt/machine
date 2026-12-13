"use client"

// sales — the message as the school's iPhone shows it in WhatsApp. The design is hogwarts' WhatsApp clone, measured there off
// iPhone screenshots (school-dashboard/messaging/mobile/chat: message-bubble, bubble-tail, bubble-timestamp, date-separator,
// chat-wallpaper, and its --wa-* colours), drawn at the phone's own point sizes: the card is about an iPhone wide, so 1px is 1pt.
// No preview card is drawn under a link: the line sends text only, and what the phone adds for a video file is not known.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"

/** One line of the 17/24 body; anything taller has wrapped. */
const LINE_PX = 24

/** iOS hugs a wrapped message's longest line; CSS keeps the width it wrapped at, so it is measured (as hogwarts does). */
function useHugLongestLine(of: ReactNode) {
  const ref = useRef<HTMLParagraphElement>(null)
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
  }, [of])
  return ref
}

/** `lang` is the message's: an Arabic one is drawn as on an Arabic phone, so the chat is mirrored. */
export function WaChat({ lang, children }: { lang: string; children: ReactNode }) {
  const rtl = lang === "ar"
  // As if it had just arrived.
  const [time] = useState(() => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))
  const text = useHugLongestLine(children)
  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      className="-mx-4 flex flex-col items-start bg-[#F4F0E9] bg-[url(/icons/whatsapp/wp-wa-chat-bg.svg)] bg-[length:432px_auto] bg-repeat px-4 pt-3 pb-[14px] text-[#0a0a0a] dark:bg-[#0B141A] dark:bg-[url(/icons/whatsapp/wp-wa-chat-bg-dark.svg)] dark:text-[#e9edef]"
      style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif' }}
    >
      <div className="mb-[14px] self-center rounded-[8px] bg-[#fdfdfd] px-[12px] py-[3px] dark:bg-[#1f2c33]">
        <span className="text-[13px] leading-[15px] font-semibold">{rtl ? "اليوم" : "Today"}</span>
      </div>
      <div className="relative flex max-w-[283px] min-w-[64px] flex-col items-start gap-[3px] rounded-[20px] rounded-es-[4px] border-[0.33px] border-black/[0.06] bg-white px-[12px] pt-[7px] pb-[6px] dark:border-black/20 dark:bg-[#202c33]">
        {/* One concave sweep from the bubble's edge down to the tip; the path points right, so each direction states its own flip. */}
        <svg aria-hidden viewBox="0 0 13.4 18" width="15" height="18" className="pointer-events-none absolute -start-[7.5px] bottom-0 scale-x-[-1] text-white rtl:scale-x-100 dark:text-[#202c33]">
          <path d="M0 0H7.5C7.5 7 9.2 13.2 13.1 16.9C13.5 17.3 13.3 18 12.7 18H0Z" fill="currentColor" />
        </svg>
        <p ref={text} dir="auto" className="max-w-[259px] text-[17px] leading-[24px] tracking-[-0.2px] break-words whitespace-pre-wrap select-text">
          {children}
        </p>
        <span className="h-[15px] self-end text-[11.5px] leading-none text-black/50 tabular-nums dark:text-[#e9edef]/50">
          <bdi>{time}</bdi>
        </span>
      </div>
    </div>
  )
}
