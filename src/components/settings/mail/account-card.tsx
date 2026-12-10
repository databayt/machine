"use client"

// settings › mail — one mailbox: status, connect / reconnect / disconnect, display name, the signature editor, toggles, preview.
import type { Editor } from "@tiptap/react"
import { useCallback, useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"

import { tr } from "../../chat/config"
import { mailDisconnect } from "../../messages/actions"
import { hasMailSettings, type MailSetting, saveMailSettings } from "../../messages/composer/api"
import { SIGNATURE_LOGO, words } from "../../messages/composer/copy"
import { PROSE, RichEditor } from "../../messages/composer/editor"
import { plainText } from "../../messages/composer/extensions"
import { FormatBar } from "../../messages/composer/format-bar"
import { signatureBody, textToHtml } from "../../messages/composer/signature"
import { ConnectForm } from "../../messages/connect-form"
import type { MailAccount } from "../../messages/types"
import { refreshMail } from "../../messages/unread"
import { errorText } from "../../messages/words"

export function AccountCard({ isAr, account, setting, onChanged }: { isAr: boolean; account: MailAccount; setting?: MailSetting; onChanged: () => void }) {
  const t = tr(isAr)
  const [displayName, setDisplayName] = useState(setting?.displayName ?? "")
  const [useOnNew, setUseOnNew] = useState(setting?.useOnNew ?? true)
  const [useOnReply, setUseOnReply] = useState(setting?.useOnReply ?? false)
  const [html, setHtml] = useState("")
  const [editor, setEditor] = useState<Editor | null>(null)
  const [reconnect, setReconnect] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)

  // The settings arrive after the card is drawn: take them once.
  const [seeded, setSeeded] = useState(!!setting)
  useEffect(() => {
    if (!setting || seeded) return
    setDisplayName(setting.displayName)
    setUseOnNew(setting.useOnNew)
    setUseOnReply(setting.useOnReply)
    setSeeded(true)
  }, [setting, seeded])

  const initial = signatureBody(setting) || (setting?.signatureText ? textToHtml(setting.signatureText) : "")
  const sync = useCallback((e: Editor) => setHtml(e.isEmpty ? "" : e.getHTML()), [])
  useEffect(() => {
    if (editor) sync(editor)
  }, [editor, sync])

  async function save() {
    if (!editor) return
    setBusy(true)
    setNote(null)
    try {
      await saveMailSettings(account.address, {
        displayName: displayName.trim(),
        signatureHtml: editor.isEmpty ? "" : editor.getHTML(),
        signatureText: editor.isEmpty ? "" : plainText(editor),
        useOnNew,
        useOnReply,
      })
      setNote({ text: t(words.saved), bad: false })
      onChanged()
    } catch (err) {
      setNote({ text: t(errorText(err)), bad: true })
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    setBusy(true)
    try {
      await mailDisconnect(account.address)
      refreshMail()
      onChanged()
    } catch (err) {
      setNote({ text: t(errorText(err)), bad: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="border-border flex flex-col gap-4 rounded-xl border p-4" aria-label={account.address}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={cn("size-2.5 rounded-full", account.connected ? "bg-green-500" : "bg-muted-foreground/40")} aria-hidden />
          <span className="font-medium" dir="ltr">
            {account.address}
          </span>
          <span className="text-muted-foreground text-xs">{account.connected ? t(words.connected) : t(words.notConnected)}</span>
        </div>
        <div className="flex gap-2">
          {account.connected && (
            <Button type="button" size="sm" variant="outline" onClick={() => setReconnect((v) => !v)}>
              {t(words.reconnect)}
            </Button>
          )}
          {account.connected && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void disconnect()}>
              {t(words.disconnect)}
            </Button>
          )}
        </div>
      </header>

      {(!account.connected || reconnect) && (
        <ConnectForm
          address={account.address}
          isAr={isAr}
          onDone={() => {
            setReconnect(false)
            onChanged()
          }}
        />
      )}

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">{t(words.displayName)}</span>
        <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} dir="auto" placeholder="Databayt" />
      </label>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{t(words.signature)}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!editor}
              onClick={() => editor?.chain().focus().setImage({ src: SIGNATURE_LOGO, alt: "Databayt", height: 32 }).run()}
            >
              {t(words.insertLogo)}
            </Button>
          </div>
        </div>
        <FormatBar editor={editor} isAr={isAr} className="self-end" />
        <div className="border-input min-h-28 rounded-md border px-3 py-2">
          <RichEditor initialHtml={initial} placeholder={t(words.signature)} label={t(words.signature)} onEditor={setEditor} onEdit={sync} className="min-h-24" />
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 text-sm">
        <span>{t(words.onNew)}</span>
        <Switch checked={useOnNew} onCheckedChange={setUseOnNew} aria-label={t(words.onNew)} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>{t(words.onReply)}</span>
        <Switch checked={useOnReply} onCheckedChange={setUseOnReply} aria-label={t(words.onReply)} />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs">{t(words.preview)}</span>
        <div className="bg-muted/40 rounded-md px-3 py-2">
          <div className={cn(PROSE, "[&_*]:[unicode-bidi:plaintext] text-sm")}>
            <p className="text-muted-foreground">-- </p>
            {/* Tiptap's own output: only what its schema allows. */}
            <div dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button type="button" disabled={busy || !editor || !hasMailSettings()} onClick={() => void save()}>
          {busy ? t(words.saving) : t(words.save)}
        </Button>
        {note && (
          <span role={note.bad ? "alert" : "status"} className={cn("text-sm", note.bad ? "text-destructive" : "text-muted-foreground")}>
            {note.text}
          </span>
        )}
      </div>
    </section>
  )
}
