"use client"

// sales — our message on the sender's iPhone, as WhatsApp draws it, copied point for point from screenshots of that phone
// (390 × 844, the English interface; the message keeps its own direction) and scaled to the card. The back chevron works,
// and a tap on the message opens its menu (wa-edit.tsx). The school has no picture of its own, so WhatsApp's default shows.
// No preview card is drawn under a link: the line sends text only, and what the phone adds for a video file is not known.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence } from "motion/react"

import { WaBubble } from "./wa-bubble"
import { WaEdit, type Editable, type Held } from "./wa-edit"
import { Avatar, Back, Battery, BellSlash, Call, Cellular, Icon, Wifi } from "./wa-icons"

/** The phone's screen, in points. */
export const PHONE = { w: 390, h: 844 }

const GLASS = "bg-[#fdfbf6] text-[#1a1a1a] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.9),0_2px_22px_rgba(0,0,0,0.07)] dark:bg-[#2a3339] dark:text-[#f2f2f2]"

type Props = { lang: string; name: string; onBack: () => void; backLabel: string; edit?: Editable; children: ReactNode }

/** `lang` is the message's: it picks the keyboard. */
export function WaScreen({ lang, name, onBack, backLabel, edit, children }: Props) {
  // As if it had just been sent.
  const [time] = useState(() => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))
  const frame = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLParagraphElement>(null)
  const [scale, setScale] = useState(1)
  const [held, setHeld] = useState<Held | null>(null)
  const [hidden, setHidden] = useState(false)
  const [edited, setEdited] = useState(false)

  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const fit = () => setScale(Math.min(el.clientWidth / PHONE.w, el.clientHeight / PHONE.h) || 1)
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  // Where the bubble sits now, in the phone's points: the lifted one starts there.
  const hold = () => {
    const el = bubble.current
    const screen = el?.closest("[data-phone]")
    if (!el || !screen || !edit) return
    const a = el.getBoundingClientRect()
    const b = screen.getBoundingClientRect()
    const by = b.width / PHONE.w
    setHeld({ top: (a.top - b.top) / by, height: a.height / by })
    setHidden(true)
  }

  return (
    <div ref={frame} className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#f3f0eb] dark:bg-[#0b141a]">
      <div
        data-phone
        dir="ltr"
        className="absolute top-0 left-1/2 overflow-hidden bg-[#f3f0eb] bg-[url(/icons/whatsapp/wp-wa-chat-bg.svg)] bg-[length:432px_auto] bg-repeat text-[#0a0a0a] dark:bg-[#0b141a] dark:bg-[url(/icons/whatsapp/wp-wa-chat-bg-dark.svg)] dark:text-[#e9edef]"
        style={{ width: PHONE.w, height: PHONE.h, transform: `translateX(-50%) scale(${scale})`, transformOrigin: "top center", fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif' }}
      >
        <header className="absolute inset-x-0 top-0 z-10 h-[101px] bg-[#f3f0eb]/[0.97] dark:bg-[#0b141a]/[0.97]">
          <div aria-hidden>
            <span className="absolute top-[15px] left-[31px] flex items-center gap-[5px] text-[17px] leading-[22px] font-semibold tracking-[-0.2px] tabular-nums">
              {time}
              <BellSlash className="h-[15px] w-[14px]" />
            </span>
            <Cellular className="absolute top-[20px] left-[285px] h-[12px] w-[19px]" />
            <Wifi className="absolute top-[20px] left-[312px] h-[12.5px] w-[17px]" />
            <Battery className="absolute top-[19.5px] left-[336px] h-[13px] w-[27px]" />
          </div>
          <button type="button" onClick={onBack} aria-label={backLabel} className={`absolute top-[47px] left-[16px] flex size-[44px] cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 ${GLASS}`}>
            <Back className="me-[3px] h-[20px] w-[11px]" />
          </button>
          <Avatar className="absolute top-[49px] left-[69px] size-[40px]" />
          <span dir="auto" className="absolute top-[58px] left-[117px] w-[195px] truncate text-left text-[17px] leading-[22px] font-semibold tracking-[-0.34px]">
            {name}
          </span>
          <span aria-hidden className={`absolute top-[47px] left-[324px] flex h-[44px] w-[50px] items-center justify-center rounded-full ${GLASS}`}>
            <Call className="ms-[3px] h-[24px] w-[32px]" />
          </span>
        </header>

        <div className="no-scrollbar absolute inset-x-0 top-0 bottom-[84px] overflow-y-auto overscroll-contain pt-[119px] pb-[12px]">
          <div className="mx-auto mb-[14px] flex h-[21px] w-[63px] items-center justify-center rounded-[10px] bg-[#fdfdfc] text-[13px] font-semibold dark:bg-[#1f2c33]">Today</div>
          <div className="flex justify-end pr-[17px]">
            <div ref={bubble} className={hidden ? "invisible" : undefined}>
              <WaBubble
                textRef={text}
                time={time}
                edited={edited}
                role={edit ? "button" : undefined}
                tabIndex={edit ? 0 : undefined}
                className={edit ? "cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-foreground/30" : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  hold()
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  hold()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    hold()
                  }
                }}
              >
                {children}
              </WaBubble>
            </div>
          </div>
        </div>

        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[84px] bg-[#f4f0eb] dark:bg-[#111b21]">
          <Icon name="plus-input-32" className="absolute top-[10px] left-[7px] size-[32px]" />
          <span className="absolute top-[10px] left-[47px] h-[32px] w-[246px] rounded-full border-[0.5px] border-black/20 bg-white dark:border-white/10 dark:bg-[#1f2c33]" />
          <Icon name="sticker-24" className="absolute top-[14px] left-[261px] size-[24px] text-[#1a1a1a] dark:text-[#e9edef]" />
          <Icon name="camera-small-32" className="absolute top-[10px] left-[305px] size-[32px]" />
          <span className="absolute top-[10px] left-[349px] flex size-[32px] items-center justify-center rounded-full bg-[#1daa61] text-white">
            <Icon name="mic-32" className="size-[23px]" />
          </span>
        </div>

        <AnimatePresence onExitComplete={() => setHidden(false)}>
          {held && edit ? (
            <WaEdit lang={lang === "ar" ? "ar" : "en"} held={held} edit={edit} time={time} edited={edited} onSaved={() => setEdited(true)} onCover={() => setHidden(false)} onClose={() => setHeld(null)}>
              {children}
            </WaEdit>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  )
}
