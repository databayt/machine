"use client"

// social — the Facebook-style "Add text" screen over the Edit post panel: Done on the end side, a bare full-height text area, a drawn-only @ button.
import { AtSignIcon } from "lucide-react"

import { Textarea } from "@/components/ui/textarea"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { PanelHeader } from "./edit-post-parts"
import { MAX_TEXT } from "./pure"

export function AddText({ text, onChange, onDone, isAr }: { text: string; onChange: (v: string) => void; onDone: () => void; isAr: boolean }) {
  const t = tr(isAr)
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-white">
      <PanelHeader
        title={t(copy.addTextTitle)}
        end={
          <button type="button" onClick={onDone} className="cursor-pointer text-[15px] font-semibold text-[#0064D1]">
            {t(copy.doneWord)}
          </button>
        }
      />
      <div className="relative min-h-0 flex-1">
        <Textarea
          dir="auto"
          autoFocus
          value={text}
          maxLength={MAX_TEXT}
          aria-label={t(copy.textLabel)}
          onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
          onChange={(e) => onChange(e.target.value)}
          className="field-sizing-fixed size-full min-h-0 resize-none rounded-none border-0 bg-transparent px-3 pt-2.5 pb-[72px] text-[22px] leading-[28px] caret-[#426BF2] shadow-none focus-visible:ring-0 md:text-[22px] dark:bg-transparent"
        />
        <button type="button" aria-disabled tabIndex={-1} aria-label={t(copy.mention)} className="absolute end-3 bottom-3 grid size-12 cursor-default place-items-center rounded-xl bg-white shadow-[0_0_18px_rgba(0,0,0,0.08)]">
          <AtSignIcon className="size-7" strokeWidth={1.7} aria-hidden />
        </button>
      </div>
    </div>
  )
}
