"use client"

// sales — the box that suggests a change to one message: the text as it is now, an optional reason, Send suggestion. Cmd+Enter and Ctrl+Enter both send.
// It changes nothing that is sent; the owner decides later.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Pill, useAction } from "../support/parts"
import { agent, isSubmitKey, submitHint } from "./keys"
import { errorText } from "./show"
import type { SuggestTarget } from "./types"
import { salesSuggest } from "./words-actions"
import { wordsCopy } from "./words-config"
import { canSend, dirOf } from "./words-pure"

export function SuggestForm({ target, before, lang, textLang, onDone, onCancel }: { target: SuggestTarget; before: string; lang: Locale; textLang: string; onDone: () => void; onCancel: () => void }) {
  const t = tr(lang === "ar")
  const [body, setBody] = useState(before)
  const [note, setNote] = useState("")
  const act = useAction()
  const ok = canSend(before, body) && !act.busy
  const send = async () => {
    if (!ok) return
    const r = await act.run(() => salesSuggest(target, before, body.trim(), note.trim() || null))
    if (r !== undefined) onDone()
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <textarea
        autoFocus
        dir={dirOf(textLang)}
        rows={5}
        maxLength={4000}
        value={body}
        aria-label={t(wordsCopy.text)}
        onChange={(e) => setBody(e.target.value)}
        // Inside the chat box's React tree: no key of this field's may reach it.
        onKeyDown={(e) => {
          e.stopPropagation()
          if (isSubmitKey(e.nativeEvent)) {
            e.preventDefault()
            void send()
          }
        }}
        className="border-foreground/15 focus:border-foreground/40 w-full resize-y rounded-lg border bg-transparent p-2 text-sm outline-none"
      />
      <input dir="auto" value={note} maxLength={300} aria-label={t(wordsCopy.note)} placeholder={t(wordsCopy.note)} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.stopPropagation()} className="border-foreground/15 focus:border-foreground/40 w-full rounded-lg border bg-transparent px-2 py-1.5 text-xs outline-none" />
      <ErrorLine error={act.error ? `${t(wordsCopy.sendFailed)} ${errorText(act.error)}` : null} />
      <div className="flex items-center gap-2">
        <Pill variant="default" disabled={!ok} onClick={() => void send()}>
          {t(act.busy ? wordsCopy.sending : wordsCopy.send)}
        </Pill>
        <Pill variant="ghost" onClick={onCancel}>
          {t(wordsCopy.cancel)}
        </Pill>
        <span dir="ltr" className="text-muted-foreground ms-auto text-xs">
          {submitHint(agent())}
        </span>
      </div>
    </div>
  )
}
