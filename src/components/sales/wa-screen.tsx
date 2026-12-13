"use client"

// sales — the school's iPhone with our message on it: hogwarts' WhatsApp clone, measured there off iPhone screenshots
// (school-dashboard/messaging/mobile: chat/message-bubble, bubble-tail, top-contact-header, input-bar,
// date-separator, chat-wallpaper, the glass styles and --wa-* colours of its globals.css), at the phone's own point sizes: the
// card is about an iPhone wide, so 1px is 1pt. It is a picture of the chat: the back chevron works, and a held (or right-
// clicked) message can be edited (wa-edit.tsx). The picture in the header is Balqalam's own (kun's
// public/brands/balqalam-avatar.jpg); the encryption card is left out.
// No preview card is drawn under a link: the line sends text only, and what the phone adds for a video file is not known.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { WaEdit, type Editable } from "./wa-edit"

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

const CHAT = {
  ar: { name: "بالقلم", today: "اليوم", message: "رسالة" },
  en: { name: "Balqalam", today: "Today", message: "Message" },
}

/** One of the clone's glyphs, in the text's colour. */
function Icon({ name, className }: { name: string; className: string }) {
  const url = `url(/icons/whatsapp/ic-wa-${name}.svg)`
  return <span aria-hidden className={cn("inline-block shrink-0 bg-current", className)} style={{ WebkitMaskImage: url, maskImage: url, WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskPosition: "center", maskPosition: "center" }} />
}

const GLASS = "border-[0.5px] border-white/65 bg-[rgba(255,253,247,0.85)] text-[#1a1a1a] backdrop-blur-[7px] shadow-[inset_1px_1px_1.5px_rgba(255,255,255,0.95),inset_-1px_-1px_1.5px_rgba(0,0,0,0.07),0_8px_40px_rgba(0,0,0,0.12)] dark:border-white/[0.18] dark:bg-[rgba(60,70,78,0.55)] dark:text-[#f2f2f2] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
const GREEN = "bg-[#1dab61] text-white"

/** `lang` is the message's: an Arabic one is drawn as on an Arabic phone, so the screen is mirrored. */
export function WaScreen({ lang, onBack, backLabel, edit, children }: { lang: string; onBack: () => void; backLabel: string; edit?: Editable; children: ReactNode }) {
  const rtl = lang === "ar"
  const words = CHAT[rtl ? "ar" : "en"]
  // As if it had just arrived.
  const [time] = useState(() => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))
  const text = useHugLongestLine(children)
  const [held, setHeld] = useState(false)
  // A press that stays put for half a second opens the menu, as on the phone; a scroll or a release cancels it.
  const press = useRef<ReturnType<typeof setTimeout>>(undefined)
  const drop = () => clearTimeout(press.current)
  useEffect(() => drop, [])
  const hold = edit
    ? {
        onPointerDown: () => {
          drop()
          press.current = setTimeout(() => setHeld(true), 500)
        },
        onPointerUp: drop,
        onPointerLeave: drop,
        onPointerCancel: drop,
        onContextMenu: (e: React.MouseEvent) => {
          e.preventDefault()
          drop()
          setHeld(true)
        },
      }
    : {}
  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      className="relative flex min-h-0 flex-1 flex-col bg-[#F4F0E9] bg-[url(/icons/whatsapp/wp-wa-chat-bg.svg)] bg-[length:432px_auto] bg-repeat text-[#0a0a0a] dark:bg-[#0B141A] dark:bg-[url(/icons/whatsapp/wp-wa-chat-bg-dark.svg)] dark:text-[#e9edef]"
      style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif' }}
    >
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10">
        {/* The thread fades out under the floating controls. */}
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[116px] bg-gradient-to-b from-[rgba(245,242,235,0.92)] via-[rgba(245,242,235,0.72)] to-transparent backdrop-blur-[14px] [mask-image:linear-gradient(to_bottom,#000_0%,#000_60%,transparent_100%)] dark:from-[rgba(11,20,26,0.92)] dark:via-[rgba(11,20,26,0.72)]" />
        {/* The status bar reads left to right in any language. */}
        <div dir="ltr" aria-hidden className="flex h-[44px] items-center justify-between px-[24px]">
          <span className="text-[16px] font-semibold tabular-nums">{time}</span>
          <span className="flex items-center gap-[6px]">
            <Icon name="status-cellular" className="h-[12px] w-[19px]" />
            <Icon name="status-wifi" className="h-[12px] w-[17px]" />
            <Icon name="status-battery" className="h-[13px] w-[27px]" />
          </span>
        </div>
        <div className="flex h-[52px] items-end gap-[9px] px-[16px] pb-[8px]">
          <button type="button" onClick={onBack} aria-label={backLabel} className={cn("pointer-events-auto flex size-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/30", GLASS)}>
            <Icon name="chevron-lt-32" className="size-[34px] rtl:scale-x-[-1]" />
          </button>
          <div className="flex h-[44px] min-w-0 flex-1 items-center gap-[10px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local file in a static export */}
            <img src="/brands/balqalam-avatar.jpg" alt="" className="size-[40px] shrink-0 rounded-full object-cover" />
            <span className="truncate text-[17px] leading-[22px] font-semibold tracking-[-0.34px]">{words.name}</span>
          </div>
          <div aria-hidden className={cn("flex h-[44px] w-[102px] shrink-0 items-center gap-[17px] rounded-full ps-[10px]", GLASS)}>
            <Icon name="video-32" className="size-[32px]" />
            <Icon name="phone-32" className="size-[32px]" />
          </div>
        </div>
      </header>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pt-[104px] pb-[14px]">
        <div className="mx-auto mb-[14px] w-fit rounded-[8px] bg-[#fdfdfd] px-[12px] py-[3px] text-[13px] leading-[15px] font-semibold dark:bg-[#1f2c33]">{words.today}</div>
        <div className="flex items-end justify-start px-[16px]">
        <div {...hold} className="relative flex max-w-[283px] min-w-[64px] flex-col items-start gap-[3px] rounded-[20px] rounded-es-[4px] border-[0.33px] border-black/[0.06] bg-white px-[12px] pt-[7px] pb-[6px] dark:border-black/20 dark:bg-[#202c33]">
          {/* One concave sweep from the bubble's edge down to the tip; the path points right, so each direction states its own flip. */}
          <svg aria-hidden viewBox="0 0 13.4 18" width="15" height="18" className="pointer-events-none absolute -start-[7.5px] bottom-0 scale-x-[-1] text-white rtl:scale-x-100 dark:text-[#202c33]">
            <path d="M0 0H7.5C7.5 7 9.2 13.2 13.1 16.9C13.5 17.3 13.3 18 12.7 18H0Z" fill="currentColor" />
          </svg>
          <p ref={text} dir="auto" className="max-w-[259px] text-[17px] leading-[24px] tracking-[-0.2px] break-words whitespace-pre-wrap select-none">
            {children}
          </p>
          <span className="h-[15px] self-end text-[11.5px] leading-none text-black/50 tabular-nums dark:text-[#e9edef]/50">
            <bdi>{time}</bdi>
          </span>
        </div>
        </div>
      </div>

      <div aria-hidden className="bg-[rgba(245,242,235,0.8)] backdrop-blur-[25px] dark:bg-[rgba(17,27,33,0.85)]">
        <div className="flex items-end gap-[8px] py-[5.5px] ps-[7px] pe-[9px]">
          <Icon name="plus-input-32" className="size-[32px]" />
          <div className="flex min-w-0 flex-1 items-center gap-[16px] rounded-[15px] border-[0.33px] border-black/10 bg-white ps-[10px] pe-[9px] py-[3px] dark:border-white/10 dark:bg-[#1f2c33]">
            <span className="min-w-0 flex-1 text-[16px] leading-[25px] tracking-[-0.32px] text-black/50 dark:text-[#e9edef]/50">{words.message}</span>
            <Icon name="sticker-24" className="size-[24px] text-[#767779] dark:text-[#8696a0]" />
          </div>
          <div className="flex shrink-0 gap-[7px] ps-[6px]">
            <Icon name="camera-small-32" className="size-[32px]" />
            <span className={cn("flex size-[32px] items-center justify-center rounded-full", GREEN)}>
              <Icon name="mic-32" className="size-[23px]" />
            </span>
          </div>
        </div>
        {/* The home indicator. */}
        <div className="flex h-[21px] items-end justify-center pb-[8px]">
          <span className="h-[5px] w-[140px] rounded-full bg-black dark:bg-white" />
        </div>
      </div>
      {held && edit ? <WaEdit lang={rtl ? "ar" : "en"} edit={edit} sent={() => text.current?.textContent ?? ""} onClose={() => setHeld(false)} /> : null}
    </div>
  )
}
