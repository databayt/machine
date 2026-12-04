"use client"

// The composer: To, Cc, Subject, body, and files. Files come from rust's picker (the page holds only
// their paths and sizes, never their bytes). A reply names the folder its original is in; reply all and
// forward arrive as drafts (Cc filled, quoted text).
import { Paperclip, X } from "lucide-react"
import { useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { tr } from "../chat/config"
import { SuggestInput } from "../contacts/suggest"
import { mailAttachPick, mailSend } from "./actions"
import { copy } from "./config"
import { errorText, type Draft, sizeText, splitAddresses } from "./pure"
import { field } from "./styles"
import type { Picked } from "./types"
import { refreshMail } from "./unread"

export function Composer({
  address,
  isAr,
  draft,
  inReplyTo,
  inReplyFolder,
  onClose,
}: {
  address: string
  isAr: boolean
  draft: Draft
  inReplyTo?: number
  inReplyFolder?: string
  /** `filed` is set after a send; absent when the draft is discarded. */
  onClose: (filed?: boolean) => void
}) {
  const t = tr(isAr)
  const [to, setTo] = useState(draft.to)
  const [cc, setCc] = useState(draft.cc ?? "")
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [files, setFiles] = useState<Picked[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick() {
    setError(null)
    try {
      const chosen = await mailAttachPick()
      setFiles((cur) => [...cur, ...chosen.filter((c) => !cur.some((f) => f.path === c.path))])
    } catch (err) {
      setError(t(errorText(err)))
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const out = await mailSend({
        address,
        to: splitAddresses(to),
        cc: splitAddresses(cc),
        subject,
        body,
        inReplyTo,
        inReplyFolder,
        attachments: files.map((f) => f.path),
      })
      refreshMail()
      onClose(out.filed)
    } catch (err) {
      setError(t(errorText(err)))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t(copy.to)}</span>
        <SuggestInput value={to} onChange={setTo} isAr={isAr} dir="ltr" autoComplete="off" spellCheck={false} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t(copy.cc)}</span>
        <SuggestInput value={cc} onChange={setCc} isAr={isAr} dir="ltr" autoComplete="off" spellCheck={false} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t(copy.subject)}</span>
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="sr-only">{t(copy.body)}</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} dir="auto" rows={12} className={cn(field, "min-h-48 resize-y leading-6")} />
      </label>
      {files.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm" aria-label={t(copy.attachments)}>
          {files.map((f) => (
            <li key={f.path} className="text-muted-foreground flex items-center justify-between gap-3">
              <span dir="auto" className="min-w-0 truncate">
                {f.name} · {sizeText(f.size)}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`${t(copy.removeFile)}: ${f.name}`}
                title={t(copy.removeFile)}
                onClick={() => setFiles((cur) => cur.filter((x) => x.path !== f.path))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy || splitAddresses(to).length === 0}>
          {busy ? t(copy.sending) : t(copy.send)}
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t(copy.attach)} title={t(copy.attach)} onClick={() => void pick()} disabled={busy}>
          <Paperclip />
        </Button>
        <Button type="button" variant="ghost" onClick={() => onClose()} disabled={busy}>
          {t(copy.discard)}
        </Button>
      </div>
    </form>
  )
}
