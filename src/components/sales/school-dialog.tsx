"use client"

// sales — one school of the Queue, opened: who it is, the whole message, and its hands (WhatsApp then Mark sent once its list is
// approved; replied, paid, a note, the formulas). `SchoolDialog` grows from the middle (a slide); the config list shows
// `SchoolBody` inside its own card.
import { useCallback, useState } from "react"

import { Dialog } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { MorphContent } from "../social/morph-content"
import { copy, queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { MessageText, MessageVideo } from "./message"
import type { Owner } from "./owners"
import { previewOf, type NextSend } from "./queue-pure"
import { RowActions, type StartFormula } from "./row-actions"
import { schoolLabel } from "./school"
import type { Wave } from "./types"
import { useSend } from "./use-send"

export type SchoolData = { waves: Wave[]; names: Record<string, string>; owners: Record<string, Owner>; isAr: boolean; onChange: () => void; onFormula?: StartFormula }

type Props = SchoolData & { send: NextSend; onClose: () => void }

export function SchoolDialog(props: Props) {
  const [closing, setClosing] = useState(false)
  const close = useCallback(() => setClosing(true), [])
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      {/* Esc closes the dialog only, not the gear panel behind it (its Esc listener sits on the window). */}
      <MorphContent label={tr(props.isAr)(slideCopy.school)} closing={closing} onClosed={props.onClose} width={390} contentKey={props.send.companyId} dir={props.isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        <SchoolBody {...props} onClose={close} />
      </MorphContent>
    </Dialog>
  )
}

export function SchoolBody({ send, waves, names, owners, isAr, onChange, onFormula, onClose }: Props) {
  const t = tr(isAr)
  const { name, detail } = schoolLabel(send, names, owners, t)
  const preview = previewOf(waves, send)
  const wa = useSend(send.companyId, t, onChange)
  // A formula is written into the chat box under the dialog: the dialog leaves first.
  const formula: StartFormula | undefined = onFormula ? (...a) => (onClose(), onFormula(...a)) : undefined
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">
            <bdi>{name}</bdi>
          </span>
          <span className="text-muted-foreground text-xs">{[detail, t(send.approved ? slideCopy.approved : queueCopy.waitsApproval)].filter(Boolean).join(" · ")}</span>
        </div>
        {send.approved ? wa.button : null}
      </div>
      {send.approved ? wa.status : null}
      {preview?.video ? <MessageVideo video={preview.video} t={t} className="w-48 self-center" /> : null}
      {preview ? <MessageText preview={preview} t={t} className="bg-muted/60 rounded-xl px-3 py-2 select-text" /> : <p className="text-muted-foreground text-sm">{t(copy.noPreview)}</p>}
      <RowActions companyId={send.companyId} t={t} onChange={onChange} onFormula={formula} />
    </div>
  )
}
