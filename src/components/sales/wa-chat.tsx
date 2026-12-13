"use client"

// sales — the message as the school's iPhone shows it in WhatsApp. An incoming bubble at the phone's own point sizes (the
// card is about an iPhone wide, so 1px is 1pt), in the 2026 shape: round, the tail at the bottom (WABetaInfo, 24 Jul 2026;
// incoming colours from WhatsApp's App Store screenshots). The wallpaper is its flat colour: the doodle is WhatsApp's art.
// No preview card is drawn under a link: the line sends text only, and what the phone adds for a video file is not known.
import { useState, type ReactNode } from "react"

/** `lang` is the message's: an Arabic one is drawn as on an Arabic phone, so the chat is mirrored. */
export function WaChat({ lang, children }: { lang: string; children: ReactNode }) {
  const rtl = lang === "ar"
  // As if it had just arrived.
  const [time] = useState(() => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))
  return (
    <div dir={rtl ? "rtl" : "ltr"} className="-mx-4 flex flex-col items-start bg-[#f4f1e9] px-3 pt-2 pb-3 dark:bg-[#0b0b0b]" style={{ fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif" }}>
      <span className="mb-2 self-center rounded-full bg-white/90 px-3 py-[3px] text-xs font-semibold text-black/60 shadow-[0_0.5px_1px_rgba(0,0,0,0.12)] dark:bg-[#242625] dark:text-white/60">
        {rtl ? "اليوم" : "Today"}
      </span>
      <div className="relative max-w-[82%] rounded-[18px] bg-white px-3 pt-[7px] pb-1.5 text-black drop-shadow-[0_0.5px_0.5px_rgba(0,0,0,0.13)] dark:bg-[#242625] dark:text-white">
        <svg aria-hidden viewBox="0 0 18 19" className="absolute bottom-0 -start-[6px] h-[19px] w-[18px] fill-white rtl:-scale-x-100 dark:fill-[#242625]">
          <path d="M6 0C6 9 5 14 0 18c5 1.5 10.500 0 14-3.500L18 0Z" />
        </svg>
        <p dir="auto" className="text-[17px] leading-[22px] break-words whitespace-pre-wrap select-text">
          {children}
          {/* Holds the time's place on the last line, or takes a line for it when there is no room. */}
          <span aria-hidden className="inline-block w-11" />
        </p>
        <span className="absolute end-3 bottom-1.5 text-[11px] leading-[14px] text-black/45 dark:text-white/55">
          <bdi>{time}</bdi>
        </span>
      </div>
    </div>
  )
}
