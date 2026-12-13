"use client"

// sales — editing a queued message the way WhatsApp does it: hold the message, pick Edit, change the words, tap the green
// check. What is edited is the template every waiting school shares, so its {school} and {video} blanks show as written.
import { useEffect, useEffectEvent, useState } from "react"
import { CheckIcon, CopyIcon, PencilIcon, XIcon } from "lucide-react"

const WORDS = {
  ar: { edit: "تعديل", copy: "نسخ", title: "تعديل الرسالة", cancel: "إلغاء", save: "حفظ", all: "لكل المدارس المنتظرة · يُملأ {school} و {video} لكل مدرسة", kept: "القوائم المعتمدة تبقى على النص القديم:" },
  en: { edit: "Edit", copy: "Copy", title: "Edit message", cancel: "Cancel", save: "Save", all: "For every waiting school · {school} and {video} are filled for each", kept: "Approved lists keep the old text:" },
}

export type Editable = {
  /** The template, blanks and all. */
  template: string
  /** Resolves with the approved lists left on the old words; rejects with the reason. */
  save: (text: string) => Promise<string[]>
}

/** Over the chat: the menu a held message opens, then the editor. `sent` is the message as the school reads it (for Copy). */
export function WaEdit({ lang, edit, sent, onClose }: { lang: "ar" | "en"; edit: Editable; sent: () => string; onClose: () => void }) {
  const w = WORDS[lang]
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(edit.template)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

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

  const changed = text.trim() !== "" && text.trim() !== edit.template.trim()
  const save = () => {
    setBusy(true)
    setNote(null)
    edit
      .save(text)
      .then((kept) => (kept.length ? setNote(`${w.kept} ${kept.join(", ")}`) : onClose()))
      .catch((e: unknown) => setNote(e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String(e.message) : String(e)))
      .finally(() => setBusy(false))
  }

  const row = "flex h-[44px] w-full cursor-pointer items-center justify-between px-[16px] text-[17px]"
  return (
    <div className={`absolute inset-0 z-30 flex flex-col ${editing ? "bg-black/40 backdrop-blur-md" : "bg-black/25 backdrop-blur-[2px]"}`} onClick={(e) => e.target === e.currentTarget && !editing && onClose()}>
      {editing ? (
        <>
          <div className="flex items-center gap-[10px] px-[16px] pt-[16px] pb-[10px] text-white">
            <button type="button" onClick={onClose} aria-label={w.cancel} className="flex size-[36px] cursor-pointer items-center justify-center rounded-full bg-black/40">
              <XIcon className="size-[20px]" aria-hidden />
            </button>
            <span className="text-[17px] font-semibold">{w.title}</span>
          </div>
          <p className="px-[16px] pb-[8px] text-[13px] leading-[17px] text-white/90">{w.all}</p>
          <div className="mt-auto flex min-h-0 flex-1 items-end gap-[8px] bg-[rgba(245,242,235,0.95)] p-[9px] dark:bg-[rgba(17,27,33,0.95)]">
            <textarea
              autoFocus
              dir="auto"
              value={text}
              maxLength={4000}
              aria-label={w.title}
              onChange={(e) => setText(e.target.value)}
              // Inside the chat box's React tree: no key of the editor's may reach it.
              onKeyDown={(e) => e.stopPropagation()}
              className="h-full min-w-0 flex-1 resize-none rounded-[20px] border-[0.33px] border-black/10 bg-white px-[14px] py-[10px] text-[17px] leading-[24px] text-[#0a0a0a] outline-none dark:border-white/10 dark:bg-[#1f2c33] dark:text-[#e9edef]"
            />
            <button type="button" onClick={save} disabled={busy || !changed} aria-label={w.save} className="flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1dab61] text-white disabled:cursor-default disabled:opacity-40">
              <CheckIcon className="size-[22px]" aria-hidden />
            </button>
          </div>
          {note ? <p className="bg-[#ffeed1] px-[16px] py-[8px] text-[13px] leading-[17px] text-[#0a0a0a]">{note}</p> : null}
        </>
      ) : (
        <div className="m-auto w-[250px] divide-y divide-black/10 overflow-hidden rounded-[13px] bg-white/95 text-[#0a0a0a] dark:divide-white/10 dark:bg-[#202c33]/95 dark:text-[#e9edef]">
          <button type="button" className={row} onClick={() => setEditing(true)}>
            {w.edit}
            <PencilIcon className="size-[20px]" aria-hidden />
          </button>
          <button type="button" className={row} onClick={() => void navigator.clipboard.writeText(sent()).finally(onClose)}>
            {w.copy}
            <CopyIcon className="size-[20px]" aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
