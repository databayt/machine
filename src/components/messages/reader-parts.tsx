"use client"

// The reader's body parts: the remote-images banner, the message (a sealed iframe, or the plain text),
// the attachment list and the notes linked to the message. Each is one block of the open message.
import { Download } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { NoteTile } from "../notes/tile"
import type { NoteFile } from "../notes/types"
import { copy, READER_SANDBOX } from "./config"
import type { MailMessage } from "./types"

/** "Images are blocked": the one place that lets remote images load for this message. */
export function ImagesBanner({ isAr, onShow }: { isAr: boolean; onShow: () => void }) {
  const t = tr(isAr)
  return (
    <div className="bg-muted flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm">
      <span className="text-muted-foreground">{t(copy.imagesBlocked)}</span>
      <Button size="sm" variant="ghost" onClick={onShow}>
        {t(copy.showImages)}
      </Button>
    </div>
  )
}

/** The message itself: the cleaned HTML in a sealed frame, else the plain text. */
export function MessageBody({ msg, isAr }: { msg: MailMessage; isAr: boolean }) {
  const t = tr(isAr)
  return msg.doc !== undefined ? (
    // Sealed: no scripts, no same-origin (READER_SANDBOX). The iframe takes the height that is left
    // and scrolls inside: a sealed frame cannot report its content's height to this page.
    <iframe title={msg.subject || t(copy.noSubject)} sandbox={READER_SANDBOX} srcDoc={msg.doc} referrerPolicy="no-referrer" className="border-border/60 min-h-96 w-full flex-1 rounded-xl border bg-white" />
  ) : (
    <div dir="auto" className="text-base leading-7 whitespace-pre-wrap break-words">
      {msg.body}
    </div>
  )
}

/** The message's attachments, each with a download button. */
export function AttachmentList({ attachments, isAr, onSave }: { attachments: MailMessage["attachments"]; isAr: boolean; onSave: (part: number) => void }) {
  const t = tr(isAr)
  if (attachments.length === 0) return null
  return (
    <ul className="flex shrink-0 flex-col gap-1 text-sm" aria-label={t(copy.attachments)}>
      {attachments.map((a) => (
        <li key={a.part} className="text-muted-foreground flex items-center justify-between gap-3">
          <span dir="auto" className="min-w-0 truncate">
            {a.name} · {a.sizeText}
          </span>
          <Button size="icon-sm" variant="ghost" aria-label={`${t(copy.download)}: ${a.name}`} title={t(copy.download)} onClick={() => onSave(a.part)}>
            <Download />
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** The notes linked to this message, as tiles. */
export function LinkedNotes({ lang, notes }: { lang: Locale; notes: NoteFile[] }) {
  const t = tr(lang === "ar")
  if (notes.length === 0) return null
  return (
    <ul className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t(copy.linkedNotes)}>
      {notes.map((n) => (
        <li key={n.path}>
          <NoteTile lang={lang} note={n} compact />
        </li>
      ))}
    </ul>
  )
}
