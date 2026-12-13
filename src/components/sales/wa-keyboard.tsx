"use client"

// sales — the iPhone keyboard under the editor, in the message's language. Its letters, space, return and delete type into
// the field; shift, 123, emoji, globe and mic are there as on the phone and do nothing.
import { ArrowBigUpIcon, DeleteIcon, GlobeIcon, MicIcon, SmileIcon } from "lucide-react"

import { cn } from "@/lib/utils"

const ROWS = {
  ar: { rows: ["ضصثقفغعهخحج", "شسيبلاتنمكط", "ذءؤرىةوزظد"], digits: "١٢٣", space: "مسافة", enter: "إدخال" },
  en: { rows: ["qwertyuiop", "asdfghjkl", "zxcvbnm"], digits: "123", space: "space", enter: "return" },
}

const KEY = "flex h-[42px] items-center justify-center rounded-[5px] shadow-[0_1px_0_rgba(0,0,0,0.3)]"
const LIGHT = "bg-white dark:bg-[#6b6b6e]"
const DARK = "bg-[#abb0bc] dark:bg-[#47474a]"

type Props = { lang: "ar" | "en"; onType: (text: string) => void; onDelete: () => void }

export function WaKeyboard({ lang, onType, onDelete }: Props) {
  const k = ROWS[lang]
  const key = (label: React.ReactNode, className: string, press?: () => void, name?: string) => (
    <button key={name ?? String(label)} type="button" tabIndex={-1} aria-label={name} onClick={press} className={cn(KEY, className)}>
      {label}
    </button>
  )
  return (
    // Pressing a key must not take the cursor out of the field.
    <div dir="ltr" aria-hidden onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} className="bg-[#d1d4db] px-[3px] pt-[8px] pb-[6px] text-[#000] select-none dark:bg-[#2b2b2d] dark:text-white">
      {k.rows.map((row, i) => (
        <div key={row} className={cn("mb-[10px] flex justify-center gap-[5px]", lang === "en" && i === 1 && "px-[18px]")}>
          {i === 2 && lang === "en" ? key(<ArrowBigUpIcon className="size-[20px]" />, cn(DARK, "me-[8px] w-[40px] shrink-0"), undefined, "shift") : null}
          {[...row].map((c) => key(c, cn(LIGHT, "min-w-0 flex-1 cursor-pointer text-[21px] leading-none"), () => onType(c)))}
          {i === 2 ? key(<DeleteIcon className="size-[20px]" />, cn(DARK, "ms-[4px] w-[38px] shrink-0 cursor-pointer"), onDelete, "delete") : null}
        </div>
      ))}
      <div className="flex gap-[6px]">
        {key(k.digits, cn(DARK, "w-[44px] shrink-0 text-[15px]"))}
        {key(<SmileIcon className="size-[20px]" />, cn(DARK, "w-[44px] shrink-0"), undefined, "emoji")}
        {key(k.space, cn(LIGHT, "flex-1 cursor-pointer text-[15px]"), () => onType(" "))}
        {key(k.enter, cn(DARK, "w-[88px] shrink-0 cursor-pointer text-[15px]"), () => onType("\n"))}
      </div>
      <div className="flex items-center justify-between px-[22px] pt-[12px] pb-[4px]">
        <GlobeIcon className="size-[24px]" />
        <MicIcon className="size-[24px]" />
      </div>
    </div>
  )
}
