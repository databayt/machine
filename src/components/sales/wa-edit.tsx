"use client"

// sales — editing a queued message as iPhone WhatsApp does it: hold the message and the chat blurs behind it, with the
// reactions above and the menu below; Edit leaves the message over the input bar (X, the text, the green check) and the
// keyboard. The held message is the chat's own bubble, lifted where it is. What is edited is
// the template every waiting school shares, so its {school} and {video} blanks show in the field as written.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { CheckIcon, CopyIcon, ForwardIcon, InfoIcon, PencilIcon, PlusIcon, ReplyIcon, StarIcon, Trash2Icon } from "lucide-react"

import { cn } from "@/lib/utils"

import { Icon, WaBubble } from "./wa-bubble"
import { WaKeyboard } from "./wa-keyboard"

const WORDS = {
  ar: { reply: "رد", forward: "إعادة توجيه", copy: "نسخ", edit: "تعديل", info: "معلومات", star: "تمييز بنجمة", delete: "حذف", more: "المزيد…", cancel: "إلغاء", save: "حفظ", field: "تعديل الرسالة", kept: "القوائم المعتمدة تبقى على النص القديم:", ok: "حسنًا" },
  en: { reply: "Reply", forward: "Forward", copy: "Copy", edit: "Edit", info: "Info", star: "Star", delete: "Delete", more: "More…", cancel: "Cancel", save: "Save", field: "Edit message", kept: "Approved lists keep the old text:", ok: "OK" },
}

export type Editable = {
  /** The template, blanks and all. */
  template: string
  /** Resolves with the approved lists left on the old words; rejects with the reason. */
  save: (text: string) => Promise<string[]>
}

type Props = { lang: "ar" | "en"; edit: Editable; time: string; editedLabel?: string; children: ReactNode; onSaved: () => void; onClose: () => void }

/** The field grows with its text this far, then scrolls. */
const FIELD_MAX = 148

export function WaEdit({ lang, edit, time, editedLabel, children, onSaved, onClose }: Props) {
  const w = WORDS[lang]
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(edit.template)
  const [busy, setBusy] = useState(false)
  const [alert, setAlert] = useState<{ text: string; done: boolean } | null>(null)
  const message = useRef<HTMLParagraphElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  // Escape leaves this layer only: heard on the window before the dialog under it can hear it.
  const leave = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape") return
    e.preventDefault()
    e.stopPropagation()
    onClose()
  })
  useEffect(() => {
    const on = (e: KeyboardEvent) => leave(e)
    window.addEventListener("keydown", on, true)
    return () => window.removeEventListener("keydown", on, true)
  }, [])

  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = "0px"
    el.style.height = `${Math.min(el.scrollHeight, FIELD_MAX)}px`
  }, [text, editing])

  // The cursor waits at the end, as on the phone.
  useEffect(() => {
    const el = field.current
    if (!editing || !el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollTop = el.scrollHeight
  }, [editing])

  const put = (value: string, from: number, to: number) => {
    const el = field.current
    if (!el) return
    el.setRangeText(value, from, to, "end")
    setText(el.value)
  }
  const type = (value: string) => field.current && put(value, field.current.selectionStart, field.current.selectionEnd)
  const erase = () => {
    const el = field.current
    if (el) put("", el.selectionStart === el.selectionEnd ? Math.max(0, el.selectionStart - 1) : el.selectionStart, el.selectionEnd)
  }

  const save = () => {
    if (!text.trim() || busy) return
    if (text.trim() === edit.template.trim()) return onClose()
    setBusy(true)
    edit
      .save(text)
      .then((kept) => {
        onSaved()
        if (kept.length) setAlert({ text: `${w.kept} ${kept.join(", ")}`, done: true })
        else onClose()
      })
      .catch((e: unknown) => setAlert({ text: e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String(e.message) : String(e), done: false }))
      .finally(() => setBusy(false))
  }

  const bubble = (
    <WaBubble textRef={message} time={time} edited={editedLabel} className="shrink-0">
      {children}
    </WaBubble>
  )
  const items = [
    { label: w.reply, Glyph: ReplyIcon },
    { label: w.forward, Glyph: ForwardIcon },
    { label: w.copy, Glyph: CopyIcon, run: () => void navigator.clipboard.writeText(message.current?.textContent ?? "").finally(onClose) },
    { label: w.edit, Glyph: PencilIcon, run: () => setEditing(true) },
    { label: w.info, Glyph: InfoIcon },
    { label: w.star, Glyph: StarIcon },
    { label: w.delete, Glyph: Trash2Icon, red: true },
  ]

  return (
    <div className="animate-in fade-in-0 absolute inset-0 z-30 flex flex-col bg-black/20 backdrop-blur-[14px] duration-200">
      {editing ? (
        <>
          {/* The message as it was, resting on the input bar. */}
          <div className="no-scrollbar flex min-h-0 flex-1 flex-col-reverse items-start overflow-y-auto px-[16px] pt-[52px] pb-[8px]">{bubble}</div>
          <div className="flex items-end gap-[9px] bg-[#f6f5f3] px-[10px] py-[7px] dark:bg-[#111b21]">
            <button type="button" onClick={onClose} aria-label={w.cancel} className="mb-[4px] flex size-[24px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#1a1a1a] dark:text-[#f2f2f2]">
              <Icon name="close-circular-24" className="size-[24px]" />
            </button>
            <textarea
              ref={field}
              dir="auto"
              rows={1}
              value={text}
              maxLength={4000}
              aria-label={w.field}
              onChange={(e) => setText(e.target.value)}
              // Inside the chat box's React tree: no key of the editor's may reach it.
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === "Enter" && e.metaKey) save()
              }}
              className="min-w-0 flex-1 resize-none rounded-[18px] border-[0.33px] border-black/10 bg-white px-[12px] py-[4px] text-[17px] leading-[24px] text-[#0a0a0a] caret-[#1dab61] outline-none dark:border-white/10 dark:bg-[#1f2c33] dark:text-[#e9edef]"
            />
            <button type="button" onClick={save} disabled={busy || !text.trim()} aria-label={w.save} className="flex size-[32px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1dab61] text-white disabled:cursor-default disabled:opacity-40">
              <CheckIcon className="size-[20px]" strokeWidth={3} aria-hidden />
            </button>
          </div>
          <WaKeyboard lang={lang} onType={type} onDelete={erase} />
        </>
      ) : (
        // Reactions and menu always fit; a long message gives up the room and scrolls, as the phone's preview does.
        <div className="animate-in zoom-in-95 flex min-h-0 flex-1 flex-col items-start justify-center gap-[8px] px-[8px] pt-[46px] pb-[14px] duration-200" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div aria-hidden className="ms-[8px] flex shrink-0 items-center gap-[10px] rounded-full bg-white px-[14px] py-[6px] text-[26px] leading-[32px] shadow-lg dark:bg-[#202c33]">
              {["👍", "❤️", "😂", "😮", "😢", "🙏"].map((e) => (
                <span key={e}>{e}</span>
              ))}
              <span className="flex size-[30px] items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/10">
                <PlusIcon className="size-[18px] text-[#767779]" />
              </span>
            </div>
            <div className="no-scrollbar flex min-h-[72px] w-full flex-col items-start overflow-y-auto px-[8px]">{bubble}</div>
            <div role="menu" className="ms-[8px] w-[250px] shrink-0 divide-y divide-black/10 overflow-hidden rounded-[13px] bg-[#f4f4f4]/95 shadow-xl dark:divide-white/10 dark:bg-[#202c33]/95">
              {items.map(({ label, Glyph, run, red }) => (
                <button key={label} type="button" role="menuitem" onClick={run ?? onClose} className={cn("flex h-[43px] w-full cursor-pointer items-center justify-between px-[16px] text-[17px] active:bg-black/10", red ? "text-[#d5232f]" : "text-[#0a0a0a] dark:text-[#e9edef]")}>
                  {label}
                  <Glyph className="size-[20px]" strokeWidth={1.6} aria-hidden />
                </button>
              ))}
              <button type="button" role="menuitem" onClick={onClose} className="flex h-[43px] w-full cursor-pointer items-center border-t-[7px] border-black/10 px-[16px] text-[17px] text-[#0a0a0a] active:bg-black/10 dark:border-black/40 dark:text-[#e9edef]">
                {w.more}
              </button>
            </div>
        </div>
      )}
      {alert ? (
        <div role="alertdialog" className="absolute inset-0 z-10 flex items-center justify-center bg-black/25">
          <div className="w-[270px] overflow-hidden rounded-[14px] bg-[#f4f4f4] text-center text-[#0a0a0a] dark:bg-[#2b2b2d] dark:text-white">
            <p dir="auto" className="px-[16px] py-[18px] text-[13px] leading-[18px]">
              {alert.text}
            </p>
            <button type="button" onClick={alert.done ? onClose : () => setAlert(null)} className="h-[44px] w-full cursor-pointer border-t border-black/10 text-[17px] font-semibold text-[#1dab61] dark:border-white/10">
              {w.ok}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
