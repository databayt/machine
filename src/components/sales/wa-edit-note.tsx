"use client"

// sales — the message edited as a note, for a wide window: the iPhone Notes page inside the same phone, measured from a
// screenshot of it (390 × 844). Back leaves, the yellow check (there once the words differ) saves. Share, more, the bottom
// tools and compose are drawn as on the phone and do nothing. A narrow window keeps WhatsApp's editor (wa-edit.tsx).
import { useEffect, useRef, type ReactNode } from "react"
import { CheckIcon, ChevronLeftIcon, EllipsisIcon, ListChecksIcon, PaperclipIcon, PenLineIcon, ShareIcon, SquarePenIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { Battery, BellSlash, Cellular, Wifi } from "./wa-icons"

type Props = { time: string; text: string; changed: boolean; busy: boolean; onText: (text: string) => void; onSave: () => void; onClose: () => void }

const GLASS = "flex h-[44px] items-center justify-center rounded-full bg-white shadow-[0_6px_32px_rgba(0,0,0,0.11)] dark:bg-[#1c1c1e]"

const Tool = ({ className, children }: { className?: string; children: ReactNode }) => (
  <span aria-hidden className={cn("flex items-center justify-center", className)}>
    {children}
  </span>
)

export function WaEditNote({ time, text, changed, busy, onText, onSave, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null)

  // The cursor waits at the end, as on the phone.
  useEffect(() => {
    const el = field.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollTop = el.scrollHeight
  }, [])

  return (
    <div className="absolute inset-0 bg-white text-[#1a1a1a] dark:bg-black dark:text-[#f2f2f2]">
      <textarea
        ref={field}
        dir="auto"
        value={text}
        maxLength={4000}
        aria-label="Edit message"
        onChange={(e) => onText(e.target.value)}
        // Inside the chat box's React tree: no key of the editor's may reach it.
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSave()
        }}
        // Each paragraph takes its own direction, as in Notes, and the words pass under the floating buttons.
        className="no-scrollbar absolute inset-0 size-full resize-none bg-transparent px-[25px] pt-[153px] pb-[104px] text-[17px] leading-[28px] tracking-[-0.2px] text-[#454545] caret-[#e3ac06] outline-none [unicode-bidi:plaintext] dark:text-[#e5e5e5]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[120px] bg-gradient-to-b from-white from-60% to-transparent dark:from-black" />
      <div aria-hidden>
        <span className="absolute top-[15px] left-[31px] flex items-center gap-[5px] text-[17px] leading-[22px] font-semibold tracking-[-0.2px] tabular-nums">
          {time}
          <BellSlash className="h-[15px] w-[14px]" />
        </span>
        <Cellular className="absolute top-[20px] left-[285px] h-[12px] w-[19px]" />
        <Wifi className="absolute top-[20px] left-[312px] h-[12.5px] w-[17px]" />
        <Battery className="absolute top-[19.5px] left-[336px] h-[13px] w-[27px]" />
      </div>

      <button type="button" onClick={onClose} aria-label="Back" className={cn(GLASS, "absolute top-[47px] left-[16px] w-[44px] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-foreground/30")}>
        <ChevronLeftIcon className="me-[3px] size-[28px]" strokeWidth={2.2} />
      </button>
      <div className="absolute top-[47px] right-[16px] flex gap-[10px]">
        <div aria-hidden className={cn(GLASS, "w-[101px] gap-[31px]")}>
          <ShareIcon className="size-[23px]" strokeWidth={1.8} />
          <EllipsisIcon className="size-[24px]" strokeWidth={2.4} />
        </div>
        {changed ? (
          <button type="button" onClick={onSave} disabled={busy || !text.trim()} aria-label="Save" className="flex size-[44px] cursor-pointer items-center justify-center rounded-full bg-[#f5bd00] text-white shadow-[0_6px_32px_rgba(0,0,0,0.11)] disabled:cursor-default disabled:opacity-40">
            <CheckIcon className="size-[24px]" strokeWidth={3} aria-hidden />
          </button>
        ) : null}
      </div>

      <div aria-hidden className={cn(GLASS, "absolute bottom-[28px] left-[28px] h-[48px] w-[165px] justify-around px-[8px]")}>
        <Tool>
          <ListChecksIcon className="size-[24px]" strokeWidth={1.8} />
        </Tool>
        <Tool>
          <PaperclipIcon className="size-[23px]" strokeWidth={1.8} />
        </Tool>
        <Tool className="size-[23px] rounded-full border-[1.8px] border-current">
          <PenLineIcon className="size-[12px]" strokeWidth={2.2} />
        </Tool>
      </div>
      <Tool className={cn(GLASS, "absolute right-[28px] bottom-[28px] size-[48px]")}>
        <SquarePenIcon className="size-[23px]" strokeWidth={1.8} />
      </Tool>
    </div>
  )
}
