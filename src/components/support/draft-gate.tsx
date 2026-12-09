"use client"

// support — a case at the human gate: the draft's text with Send and Edit.
import { useEffect, useState } from "react"
import type { Locale } from "@/components/local/config"

import { editDraft, readDraft, requestSend } from "./actions"
import { SendRow } from "./send"
import { copy } from "./config"
import { ErrorLine, Muted, Pill, useAction, type T } from "./parts"
import { canSendHere, isInAppDoor, sendOf } from "./view"
import type { Case, SendMeta } from "./types"

/**
 * The draft's text with Send and Edit. A WhatsApp case at the send stage gets the real Send row (preview, confirm, the Mac sends it when
 * free). A report or chatbot case keeps the old Send: its `send` delivers at once through the hogwarts inbox.
 */
export function DraftGate({ c, sends, lang, now, t, onChange }: { c: Case; sends: SendMeta[]; lang: Locale; now: number; t: T; onChange: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const [readError, setReadError] = useState(false)
  const [printed, setPrinted] = useState<string | null>(null)
  const send = useAction()
  const edit = useAction()

  useEffect(() => {
    setText(null)
    setReadError(false)
    if (!c.draftPath) return
    let live = true
    readDraft(c.draftPath).then(
      (s) => live && setText(s),
      () => live && setReadError(true),
    )
    return () => {
      live = false
    }
  }, [c.draftPath, c.updatedAt])

  return (
    <div className="flex flex-col gap-3">
      {!c.draftPath ? (
        <Muted>{t(copy.noDraft)}</Muted>
      ) : readError ? (
        <Muted>{t(copy.draftFailed)}</Muted>
      ) : text === null ? (
        <Muted>{t(copy.loading)}</Muted>
      ) : (
        <p dir="auto" className="bg-muted/60 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl p-3 text-sm leading-relaxed">
          {text}
        </p>
      )}
      {canSendHere(c) && <SendRow c={c} meta={sendOf(sends, c.id)} now={now} lang={lang} t={t} onChange={onChange} />}
      <div className="flex flex-wrap items-center gap-2">
        {isInAppDoor(c.door) && (
          <Pill
            variant="default"
            disabled={send.busy || c.sendRequested || !c.draftPath}
            onClick={() =>
              void send.run(async () => {
                setPrinted(await requestSend(c.id))
                onChange()
              })
            }
          >
            {c.sendRequested ? t(copy.sendRequested) : t(copy.send)}
          </Pill>
        )}
        {c.draftPath && (
          <Pill disabled={edit.busy} onClick={() => void edit.run(() => editDraft(c.draftPath!))}>
            {t(copy.edit)}
          </Pill>
        )}
      </div>
      {printed !== null && (
        <div className="flex flex-col gap-1">
          <Muted className="text-xs">{t(copy.sendNote)}</Muted>
          <pre dir="ltr" className="bg-muted/60 overflow-x-auto whitespace-pre-wrap break-all rounded-xl p-3 text-xs select-all">
            {printed || "—"}
          </pre>
        </div>
      )}
      <ErrorLine error={send.error ?? edit.error} />
    </div>
  )
}
