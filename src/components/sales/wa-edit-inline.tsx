"use client"

// sales — the message edited where it is, for a wide window: the bubble itself takes the typing and has the phone's whole
// screen, with X and the green check under it and no drawn keyboard (a narrow window keeps the phone's editor, wa-edit.tsx).
import { useEffect, useRef } from "react"
import { CheckIcon } from "lucide-react"

import { Icon } from "./wa-icons"

type Props = { text: string; busy: boolean; onText: (text: string) => void; onSave: () => void; onClose: () => void }

// The sizing copy and the field must wrap alike, so they share every measure.
const LINES = "col-start-1 row-start-1 min-w-0 text-[17px] leading-[24px] tracking-[-0.2px] break-words whitespace-pre-wrap"

export function WaEditInline({ text, busy, onText, onSave, onClose }: Props) {
  const scroll = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  // The cursor waits at the end, as on the phone.
  useEffect(() => {
    const el = field.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [])

  return (
    <div className="absolute inset-0 flex flex-col">
      <div ref={scroll} className="no-scrollbar mt-[50px] min-h-0 flex-1 overflow-y-auto px-[17px] pt-[8px] pb-[12px]">
        <div className="ms-auto grid w-[340px] rounded-[19px] rounded-br-[6px] bg-[#d9fcd3] px-[12px] py-[8px] text-[#0a0a0a] dark:bg-[#005c4b] dark:text-[#e9edef]">
          {/* Unseen, it gives the field its height: the whole message shows and the screen does the scrolling. */}
          <div aria-hidden dir="auto" className={`invisible ${LINES}`}>
            {`${text} `}
          </div>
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
            className={`resize-none overflow-hidden bg-transparent p-0 caret-[#1daa61] outline-none ${LINES}`}
          />
        </div>
      </div>
      <div className="flex items-center justify-between bg-[#f4f0eb] px-[14px] py-[10px] dark:bg-[#111b21]">
        <button type="button" onClick={onClose} aria-label="Cancel" className="flex size-[32px] cursor-pointer items-center justify-center rounded-full text-[#1a1a1a] dark:text-[#f2f2f2]">
          <Icon name="close-circular-24" className="size-[24px]" />
        </button>
        <button type="button" onClick={onSave} disabled={busy || !text.trim()} aria-label="Save" className="flex size-[32px] cursor-pointer items-center justify-center rounded-full bg-[#1daa61] text-white disabled:cursor-default disabled:opacity-40">
          <CheckIcon className="size-[20px]" strokeWidth={3} aria-hidden />
        </button>
      </div>
    </div>
  )
}
