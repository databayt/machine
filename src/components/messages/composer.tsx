"use client"

// The composer, in the shape of Apple Mail's: a glass pill on top (reply kind, Aa, emoji, header fields, attach) with a round
// Send button, borderless To / Cc / Subject / From rows, a glass format bar, and a Tiptap body that fills the rest. Files come
// from rust's picker (the page holds only their paths and sizes). A reply names the folder its original is in; reply all and
// forward arrive as drafts (Cc filled, quoted text). The signature is the From account's, swapped when From changes.
import type { Editor } from "@tiptap/react"
import { X } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

import { tr } from "../chat/config"
import { SuggestInput } from "../contacts/suggest"
import { mailAccounts, mailAttachPick } from "./actions"
import { loadMailSettings, type MailSetting, sendMail } from "./composer/api"
import { words } from "./composer/copy"
import { RichEditor } from "./composer/editor"
import { plainText, setSignature } from "./composer/extensions"
import { FormatBar } from "./composer/format-bar"
import { type FromOption, FromSelect } from "./composer/from-select"
import { signatureBlock, textToHtml, wantsSignature } from "./composer/signature"
import { kindOf, TopBar } from "./composer/toolbar"
import type { Draft, MailAccount, Picked, Replace } from "./types"
import { refreshMail } from "./unread"
import { errorText, splitAddresses } from "./words"

const bare = "h-8 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-border/60 flex items-center gap-2 border-b py-0.5 text-sm">
      <span className="text-muted-foreground w-[4.5rem] shrink-0">{label}</span>
      <div className="flex min-w-0 flex-1 items-center">{children}</div>
    </div>
  )
}

export function Composer({
  address,
  isAr,
  draft,
  inReplyTo,
  inReplyFolder,
  replace,
  onClose,
}: {
  address: string
  isAr: boolean
  draft: Draft
  inReplyTo?: number
  inReplyFolder?: string
  /** The server draft this form was opened from: it is deleted after a send, and its signature is already in its text. */
  replace?: Replace
  /** Set after a send; absent when the draft is discarded. */
  onClose: (done?: { filed: boolean; draftKept: boolean }) => void
}) {
  const t = tr(isAr)
  const [to, setTo] = useState(draft.to)
  const [cc, setCc] = useState(draft.cc ?? "")
  const [bcc, setBcc] = useState("")
  const [replyTo, setReplyTo] = useState("")
  const [showBcc, setShowBcc] = useState(false)
  const [showReplyTo, setShowReplyTo] = useState(false)
  const [subject, setSubject] = useState(draft.subject)
  const [from, setFrom] = useState(address)
  const [files, setFiles] = useState<Picked[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formatOn, setFormatOn] = useState(true)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [touched, setTouched] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [settings, setSettings] = useState<MailSetting[] | null>(null)
  const [accounts, setAccounts] = useState<MailAccount[]>([])

  // A draft from the server is finished text: a signature is not added to it, and it is not a quoted reply.
  const quoted = draft.body.trim() !== ""
  const initialHtml = useMemo(() => textToHtml(draft.body), [draft.body])
  const kind = kindOf(inReplyTo, draft.subject)

  useEffect(() => {
    let live = true
    void Promise.all([loadMailSettings(), mailAccounts().catch(() => [] as MailAccount[])]).then(([s, a]) => {
      if (!live) return
      setSettings(s)
      setAccounts(a)
    })
    return () => {
      live = false
    }
  }, [])

  // The signature of the From account; a change of From swaps the block.
  useEffect(() => {
    if (!editor || settings === null) return
    const mine = settings.find((s) => s.address === from)
    setSignature(editor, !replace && wantsSignature(mine, quoted) ? signatureBlock(mine) : "", quoted ? "after-lead" : "end")
  }, [editor, settings, from, quoted, replace])

  const options: FromOption[] = useMemo(() => {
    const addrs = new Set<string>([address])
    for (const a of accounts) if (a.connected) addrs.add(a.address)
    for (const s of settings ?? []) if (s.connected) addrs.add(s.address)
    return [...addrs].map((a) => ({ address: a, displayName: settings?.find((s) => s.address === a)?.displayName ?? "" }))
  }, [accounts, settings, address])

  const dirty = touched || to !== draft.to || cc !== (draft.cc ?? "") || bcc !== "" || subject !== draft.subject || files.length > 0
  const canSend = splitAddresses(to).length > 0

  const onEdit = useCallback(() => setTouched(true), [])

  async function pick() {
    setError(null)
    try {
      const chosen = await mailAttachPick()
      setFiles((cur) => [...cur, ...chosen.filter((c) => !cur.some((f) => f.path === c.path))])
    } catch (err) {
      setError(t(errorText(err)))
    }
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault()
    if (busy || !canSend || !editor) return
    setBusy(true)
    setError(null)
    try {
      const out = await sendMail({
        address: from,
        to: splitAddresses(to),
        cc: splitAddresses(cc),
        bcc: showBcc ? splitAddresses(bcc) : [],
        replyTo: showReplyTo ? splitAddresses(replyTo) : [],
        subject,
        body: plainText(editor),
        html: editor.getHTML(),
        inReplyTo,
        inReplyFolder,
        attachments: files.map((f) => f.path),
        replace,
      })
      refreshMail()
      onClose({ filed: out.filed, draftKept: out.draftKept })
    } catch (err) {
      setError(t(errorText(err)))
      setBusy(false)
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "d") {
      e.preventDefault()
      void submit()
    } else if (e.key === "Escape" && !e.defaultPrevented && !busy) {
      // A popover or menu inside the form closes itself first.
      if ((e.target as HTMLElement).closest('[data-slot="popover-content"],[role="menu"]')) return
      e.preventDefault()
      if (dirty) setConfirm(true)
      else onClose()
    }
  }

  const input = (value: string, set: (v: string) => void) => (
    <SuggestInput value={value} onChange={set} isAr={isAr} dir="ltr" autoComplete="off" spellCheck={false} className={bare} />
  )

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} className="flex min-h-full flex-col">
      <TopBar
        isAr={isAr}
        kind={kind}
        editor={editor}
        formatOn={formatOn}
        onFormat={() => setFormatOn((v) => !v)}
        showBcc={showBcc}
        showReplyTo={showReplyTo}
        onBcc={() => setShowBcc((v) => !v)}
        onReplyTo={() => setShowReplyTo((v) => !v)}
        onAttach={() => void pick()}
        canSend={canSend}
        busy={busy}
      />
      {confirm && (
        <div role="alertdialog" aria-label={t(words.discardAsk)} className="bg-muted/60 mb-2 flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm">
          <span>{t(words.discardAsk)}</span>
          <span className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              {t(words.keep)}
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => onClose()}>
              {t(words.discard)}
            </Button>
          </span>
        </div>
      )}
      <Row label={t(words.to)}>{input(to, setTo)}</Row>
      <Row label={t(words.cc)}>{input(cc, setCc)}</Row>
      {showBcc && <Row label={t(words.bcc)}>{input(bcc, setBcc)}</Row>}
      {showReplyTo && <Row label={t(words.replyTo)}>{input(replyTo, setReplyTo)}</Row>}
      <Row label={t(words.subject)}>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" aria-label={t(words.subject)} className="h-8 w-full bg-transparent outline-none" />
      </Row>
      <Row label={t(words.from)}>
        <FromSelect value={from} options={options} onChange={setFrom} label={t(words.from)} />
      </Row>
      {formatOn && (
        <div className="flex justify-end py-2">
          <FormatBar editor={editor} isAr={isAr} />
        </div>
      )}
      <RichEditor
        initialHtml={initialHtml}
        placeholder={t(words.placeholder)}
        label={t(words.newMessage)}
        autoFocus={!!to}
        onEditor={setEditor}
        onEdit={onEdit}
        className={cn("min-h-48 flex-1 cursor-text pt-3", !formatOn && "pt-4")}
      />
      {files.length > 0 && (
        <ul className="border-border/60 mt-2 flex flex-col gap-1 border-t pt-2 text-sm" aria-label={t(words.attachments)}>
          {files.map((f) => (
            <li key={f.path} className="text-muted-foreground flex items-center justify-between gap-3">
              <span dir="auto" className="min-w-0 truncate">
                {f.name} · {f.sizeText}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`${t(words.removeFile)}: ${f.name}`}
                title={t(words.removeFile)}
                onClick={() => setFiles((cur) => cur.filter((x) => x.path !== f.path))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-destructive pt-2 text-sm">
          {error}
        </p>
      )}
    </form>
  )
}
