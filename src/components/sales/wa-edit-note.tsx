"use client"

// sales — the message edited as a note, for a wide window: the iPhone Notes page inside the same phone, measured from a
// screenshot of it (390 × 844). As there, it pushes in from the side, opens at the top, scrolls as one page under glass
// buttons and carries a list on at Return. Back leaves, the yellow check (there once the words differ) saves. Share, more,
// the bottom tools and compose are drawn as on the phone and do nothing. A narrow window keeps WhatsApp's editor.
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { CheckIcon, ChevronLeftIcon, EllipsisIcon, ListChecksIcon, PaperclipIcon, PenLineIcon, ShareIcon, SquarePenIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { onReturn } from "./note-pure"
import { useNoteFollow } from "./use-note-follow"
import { Battery, BellSlash, Cellular, Wifi } from "./wa-icons"

type Props = { time: string; text: string; changed: boolean; busy: boolean; onText: (text: string) => void; onSave: () => void; onClose: () => void }

// The push iOS makes between a list and a note.
const PUSH = { duration: 0.42, ease: [0.32, 0.72, 0, 1] } as const
const POP = { type: "spring", stiffness: 500, damping: 34 } as const
const GLASS = "flex h-[44px] items-center justify-center rounded-full border-[0.5px] border-white/80 bg-white/80 shadow-[0_6px_32px_rgba(0,0,0,0.11)] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-[#1c1c1e]/80"
// What is only drawn lets a click through to the words under it.
const DRAWN = "pointer-events-none"
const PRESS = "cursor-pointer outline-none transition-transform duration-150 active:scale-90 focus-visible:ring-2 focus-visible:ring-foreground/30"
// The sizing copy and the field must wrap alike, so they share every measure. Each paragraph takes its own direction.
const PAGE = "col-start-1 row-start-1 min-w-0 px-[25px] pt-[153px] pb-[120px] text-[17px] leading-[28px] tracking-[-0.2px] break-words whitespace-pre-wrap [unicode-bidi:plaintext]"

const Tool = ({ className, children }: { className?: string; children: ReactNode }) => (
  <span aria-hidden className={cn("flex items-center justify-center", className)}>
    {children}
  </span>
)

export function WaEditNote({ time, text, changed, busy, onText, onSave, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLDivElement>(null)
  const follow = useNoteFollow(page, copy, field, text)

  // Opens at the top with the cursor before the first word.
  useEffect(() => {
    const el = field.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(0, 0)
  }, [])

  const keyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Inside the chat box's React tree: no key of the editor's may reach it.
    e.stopPropagation()
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return
    if (e.metaKey || e.ctrlKey) return onSave()
    const el = e.currentTarget
    const edit = e.shiftKey ? null : onReturn(el.value, el.selectionStart, el.selectionEnd)
    if (!edit) return
    e.preventDefault()
    el.setSelectionRange(edit.from, edit.to)
    // Through the browser's own editing, so undo takes it back.
    document.execCommand(edit.insert ? "insertText" : "delete", false, edit.insert)
  }

  return (
    <motion.div className="absolute inset-0 bg-white text-[#1a1a1a] shadow-[-12px_0_40px_rgba(0,0,0,0.12)] dark:bg-black dark:text-[#f2f2f2]" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={PUSH}>
      <div ref={page} className="no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain">
        <div className="grid min-h-full">
          {/* Unseen, it gives the field its height, so the page scrolls and not a box inside it. */}
          <div ref={copy} aria-hidden dir="auto" className={cn("invisible", PAGE)}>
            {`${text} `}
          </div>
          <textarea
            ref={field}
            dir="auto"
            value={text}
            maxLength={4000}
            aria-label="Edit message"
            onChange={(e) => onText(e.target.value)}
            onKeyDown={keyDown}
            onKeyUp={(e) => /^(Arrow|Page|Home|End)/.test(e.key) && follow()}
            onScroll={(e) => (e.currentTarget.scrollTop = 0)}
            className={cn("resize-none overflow-hidden bg-transparent text-[#454545] caret-[#e3ac06] outline-none selection:bg-[#f5bd00]/30 dark:text-[#e5e5e5]", PAGE)}
          />
        </div>
      </div>

      {/* The words soften as they pass under the status bar and the buttons. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[132px] bg-gradient-to-b from-white from-45% to-transparent backdrop-blur-md [mask-image:linear-gradient(#000_70%,transparent)] dark:from-black" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[92px] bg-gradient-to-t from-white/90 to-transparent dark:from-black/90" />
      <div aria-hidden className={DRAWN}>
        <span className="absolute top-[15px] left-[31px] flex items-center gap-[5px] text-[17px] leading-[22px] font-semibold tracking-[-0.2px] tabular-nums">
          {time}
          <BellSlash className="h-[15px] w-[14px]" />
        </span>
        <Cellular className="absolute top-[20px] left-[285px] h-[12px] w-[19px]" />
        <Wifi className="absolute top-[20px] left-[312px] h-[12.5px] w-[17px]" />
        <Battery className="absolute top-[19.5px] left-[336px] h-[13px] w-[27px]" />
      </div>

      <button type="button" onClick={onClose} aria-label="Back" className={cn(GLASS, PRESS, "absolute top-[47px] left-[16px] w-[44px]")}>
        <ChevronLeftIcon className="me-[3px] size-[28px]" strokeWidth={2.2} />
      </button>
      <div className="pointer-events-none absolute top-[47px] right-[16px] flex">
        <div aria-hidden className={cn(GLASS, DRAWN, "w-[101px] gap-[31px]")}>
          <ShareIcon className="size-[23px]" strokeWidth={1.8} />
          <EllipsisIcon className="size-[24px]" strokeWidth={2.4} />
        </div>
        <AnimatePresence initial={false}>
          {changed ? (
            <motion.div className="flex justify-end" initial={{ width: 0, opacity: 0, scale: 0.4 }} animate={{ width: 54, opacity: 1, scale: 1 }} exit={{ width: 0, opacity: 0, scale: 0.4 }} transition={POP}>
              <button type="button" onClick={onSave} disabled={busy || !text.trim()} aria-label="Save" className={cn(PRESS, "pointer-events-auto flex size-[44px] shrink-0 items-center justify-center rounded-full bg-[#f5bd00] text-white shadow-[0_6px_32px_rgba(0,0,0,0.11)] disabled:cursor-default disabled:opacity-40")}>
                <CheckIcon className="size-[24px]" strokeWidth={3} aria-hidden />
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <div aria-hidden className={cn(GLASS, DRAWN, "absolute bottom-[28px] left-[28px] h-[48px] w-[165px] justify-around px-[8px]")}>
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
      <Tool className={cn(GLASS, DRAWN, "absolute right-[28px] bottom-[28px] size-[48px]")}>
        <SquarePenIcon className="size-[23px]" strokeWidth={1.8} />
      </Tool>
    </motion.div>
  )
}
