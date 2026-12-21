"use client"

// sales — the message's menu and editor, as iPhone WhatsApp does them: a tap dims the chat, the message rises and grows a
// little, the reactions open above it and the menu drops over its foot; Edit leaves the message over the input bar (X, the
// text, the green check) and the keyboard. A wide window edits it as an iPhone note instead (wa-edit-note.tsx). What is
// edited is the template every waiting school shares, so its {school} and {video} blanks show in the field as written.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { CheckIcon, PlusIcon } from "lucide-react"
import { motion } from "motion/react"

import { cn } from "@/lib/utils"

import { DESKTOP_QUERY } from "../report/config"
import { useMediaQuery } from "../report/use-media"
import { isSubmitKey } from "./keys"
import { WaBubble } from "./wa-bubble"
import { WaEditNote } from "./wa-edit-note"
import { CopyDocs, Forward, Icon, MetaAi, More, Pencil, Reply, Trash } from "./wa-icons"
import { WaKeyboard } from "./wa-keyboard"

export type Editable = {
  /** The template, blanks and all. */
  template: string
  /** Resolves with the approved lists left on the old words; rejects with the reason. */
  save: (text: string) => Promise<string[]>
}

/** Where the held bubble was, in the phone's points. */
export type Held = { top: number; height: number }

type Props = { lang: "ar" | "en"; held: Held; edit: Editable; time: string; edited: boolean; children: ReactNode; onSaved: () => void; /** The note covers the phone: the message under it may show again. */ onCover: () => void; onClose: () => void }

// The phone's own places: the reactions start under the status bar, the menu ends above the home area.
const LIFT = 1.026
const BUBBLE_TOP = 110
const MENU_TOP = 475
const SPRING = { type: "spring", stiffness: 420, damping: 34 } as const
const GLASS = "border border-white/70 bg-[rgba(240,240,238,0.84)] shadow-[0_12px_44px_rgba(0,0,0,0.16)] backdrop-blur-[28px] backdrop-saturate-150 dark:border-white/10 dark:bg-[rgba(44,52,58,0.85)]"

/** The field grows with its text this far, then scrolls. */
const FIELD_MAX = 148

export function WaEdit({ lang, held, edit, time, edited, children, onSaved, onCover, onClose }: Props) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(edit.template)
  const [busy, setBusy] = useState(false)
  const [alert, setAlert] = useState<{ text: string; done: boolean } | null>(null)
  const message = useRef<HTMLParagraphElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const wide = useMediaQuery(DESKTOP_QUERY)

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
  }, [text, editing, wide])

  // The cursor waits at the end, as on the phone.
  useEffect(() => {
    const el = field.current
    if (!editing || !el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollTop = el.scrollHeight
  }, [editing, wide])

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
        if (kept.length) setAlert({ text: `Approved lists keep the old text: ${kept.join(", ")}`, done: true })
        else onClose()
      })
      .catch((e: unknown) => setAlert({ text: e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String(e.message) : String(e), done: false }))
      .finally(() => setBusy(false))
  }

  const bubble = (
    <WaBubble textRef={message} time={time} edited={edited} className="shrink-0">
      {children}
    </WaBubble>
  )
  const items = [
    { label: "Reply", Glyph: Reply },
    { label: "Forward", Glyph: Forward },
    { label: "Copy", Glyph: CopyDocs, run: () => void navigator.clipboard.writeText(message.current?.textContent ?? "").finally(onClose) },
    {
      label: "Edit",
      Glyph: Pencil,
      run: () => {
        setEditing(true)
        if (wide) onCover()
      },
    },
    { label: "Ask Meta AI", Glyph: MetaAi },
    { label: "Delete", Glyph: Trash, red: true },
  ]
  // The message rises only as far as it must for the menu to sit under it; a long one rises to the top and is covered.
  const top = Math.min(held.top, Math.max(BUBBLE_TOP, MENU_TOP - 8 - held.height * LIFT))
  const menuTop = Math.min(top + held.height * LIFT + 8, MENU_TOP)
  const item = "flex h-[42.33px] w-full cursor-pointer items-center gap-[14px] pl-[25px] text-[17px] tracking-[-0.3px] outline-none hover:bg-black/[0.04] focus-visible:bg-black/[0.06]"

  return (
    <motion.div className="absolute inset-0 z-30" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
      {editing && wide ? null : <motion.div
        aria-hidden
        onClick={editing ? undefined : onClose}
        className={cn("absolute inset-0", editing ? "bg-black/30 backdrop-blur-[14px]" : "bg-black/30")}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
      />}
      {editing && wide ? (
        <WaEditNote time={time} text={text} changed={text.trim() !== edit.template.trim()} busy={busy} onText={setText} onSave={save} onClose={onClose} />
      ) : editing ? (
        <div className="absolute inset-0 flex flex-col">
          {/* The message as it was, resting on the input bar. */}
          <div className="no-scrollbar flex min-h-0 flex-1 mt-[50px] flex-col-reverse items-end overflow-y-auto pr-[17px] pb-[8px]">{bubble}</div>
          <div className="flex items-end gap-[9px] bg-[#f4f0eb] px-[10px] py-[7px] dark:bg-[#111b21]">
            <button type="button" onClick={onClose} aria-label="Cancel" className="mb-[4px] flex size-[24px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#1a1a1a] dark:text-[#f2f2f2]">
              <Icon name="close-circular-24" className="size-[24px]" />
            </button>
            <textarea
              ref={field}
              dir="auto"
              rows={1}
              value={text}
              maxLength={4000}
              aria-label="Edit message"
              onChange={(e) => setText(e.target.value)}
              // Inside the chat box's React tree: no key of the editor's may reach it.
              onKeyDown={(e) => {
                e.stopPropagation()
                if (isSubmitKey(e)) save()
              }}
              className="min-w-0 flex-1 resize-none rounded-[18px] border-[0.5px] border-black/15 bg-white px-[12px] py-[4px] text-[17px] leading-[24px] text-[#0a0a0a] caret-[#1daa61] outline-none dark:border-white/10 dark:bg-[#1f2c33] dark:text-[#e9edef]"
            />
            <button type="button" onClick={save} disabled={busy || !text.trim()} aria-label="Save" className="flex size-[32px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1daa61] text-white disabled:cursor-default disabled:opacity-40">
              <CheckIcon className="size-[20px]" strokeWidth={3} aria-hidden />
            </button>
          </div>
          <WaKeyboard lang={lang} onType={type} onDelete={erase} />
        </div>
      ) : (
        <>
          <motion.div className="absolute right-[17px] origin-top-right" initial={{ top: held.top, scale: 1 }} animate={{ top, scale: LIFT }} exit={{ top: held.top, scale: 1 }} transition={SPRING}>
            {bubble}
          </motion.div>
          <motion.div aria-hidden className={cn("absolute left-[38px] h-[56px] w-[336px] origin-bottom-right overflow-hidden rounded-full", GLASS)} style={{ top: top - 63 }} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={SPRING}>
            {["👍", "❤️", "😂", "😮", "😢", "🙏", "👏"].map((e, i) => (
              <motion.span key={e} className="absolute top-[9px] w-[40px] text-center text-[31px] leading-[38px]" style={{ left: 3 + i * 43 }} initial={{ scale: 0.2 }} animate={{ scale: 1 }} transition={{ ...SPRING, delay: 0.03 * i }}>
                {e}
              </motion.span>
            ))}
            <span className="absolute top-[9px] left-[289px] flex size-[36px] items-center justify-center rounded-full bg-[#f6f5f3] shadow-[0_0_10px_rgba(0,0,0,0.06)] dark:bg-[#3a444b]">
              <PlusIcon className="size-[24px] text-[#4a4a4a] dark:text-[#d0d0d0]" strokeWidth={1.8} />
            </span>
          </motion.div>
          <motion.div role="menu" className={cn("absolute right-[17px] w-[249px] origin-top-right overflow-hidden rounded-[34px] py-[9px]", GLASS)} style={{ top: menuTop }} initial={{ opacity: 0, scale: 0.2 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.2 }} transition={SPRING}>
            {items.map(({ label, Glyph, run, red }) => (
              <button key={label} type="button" role="menuitem" onClick={run ?? onClose} className={cn(item, red ? "text-[#ae2237] dark:text-[#ff6b6b]" : "text-[#0a0a0a] dark:text-[#e9edef]")}>
                <Glyph className="size-[20px] shrink-0" />
                {label}
              </button>
            ))}
            <div aria-hidden className="mx-[23px] flex h-[20px] items-center">
              <span className="h-px w-full bg-black/10 dark:bg-white/15" />
            </div>
            <button type="button" role="menuitem" onClick={onClose} className={cn(item, "text-[#0a0a0a] dark:text-[#e9edef]")}>
              <More className="size-[20px] shrink-0" />
              More...
            </button>
          </motion.div>
        </>
      )}
      {alert ? (
        <div role="alertdialog" className="absolute inset-0 z-10 flex items-center justify-center bg-black/25">
          <div className="w-[270px] overflow-hidden rounded-[14px] bg-[#f4f4f4] text-center text-[#0a0a0a] dark:bg-[#2b2b2d] dark:text-white">
            <p dir="auto" className="px-[16px] py-[18px] text-[13px] leading-[18px]">
              {alert.text}
            </p>
            <button type="button" onClick={alert.done ? onClose : () => setAlert(null)} className="h-[44px] w-full cursor-pointer border-t border-black/10 text-[17px] font-semibold text-[#1dab61] dark:border-white/10">
              OK
            </button>
          </div>
        </div>
      ) : null}
    </motion.div>
  )
}
