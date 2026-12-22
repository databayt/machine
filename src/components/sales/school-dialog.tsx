"use client"

// sales — one school of the Queue, opened: the message as it will reach it. A WhatsApp message is the whole chat screen on the
// school's phone (wa-screen.tsx), an email is who it is to and the mail; neither carries the app's controls (those are in Follow
// up and Funnel). `SchoolDialog` grows from the middle (a slide); the config list shows `SchoolBody` inside its own card.
import { useCallback, useState } from "react"

import { Dialog } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { MorphContent } from "../social/morph-content"
import { editMessage } from "./actions"
import { Body, EmailPreview } from "./channel-preview"
import { copy, queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { OpeningBox } from "./opening-box"
import type { Owner } from "./owners"
import { nextSends, previewOf, type NextSend } from "./queue-pure"
import { fillMessage, needsOpening } from "./reach"
import { schoolLabel } from "./school"
import type { Wave } from "./types"
import { useOpening } from "./use-opening"
import { WaScreen } from "./wa-screen"

export type SchoolData = { waves: Wave[]; names: Record<string, string>; owners: Record<string, Owner>; isAr: boolean; /** A message was edited: read the files again. */ onChange: () => void }

type Props = SchoolData & { send: NextSend; onClose: () => void }

export function SchoolDialog(props: Props) {
  const phone = previewOf(props.waves, props.send)?.lane.toLowerCase() === "whatsapp"
  const [closing, setClosing] = useState(false)
  const close = useCallback(() => setClosing(true), [])
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      {/* Esc closes the dialog only, not the gear panel behind it (its Esc listener sits on the window). */}
      <MorphContent label={tr(props.isAr)(slideCopy.school)} closing={closing} onClosed={props.onClose} width={390} phone={phone} contentKey={props.send.companyId} dir={props.isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        <SchoolBody {...props} onClose={close} />
      </MorphContent>
    </Dialog>
  )
}

/** `onClose` leaves the school: the dialog closes, or the config list comes back. */
export function SchoolBody({ send: opened, waves, names, owners, isAr, onChange, onClose }: Props) {
  const t = tr(isAr)
  // The school as the files have it now: an edit can move it to the next version of its message.
  const send = nextSends(waves, Number.MAX_SAFE_INTEGER).find((x) => x.companyId === opened.companyId) ?? opened
  const preview = previewOf(waves, send)
  const { name, named, detail } = schoolLabel(send, names, owners, t, preview?.lang)
  const school = named ? name : undefined
  const opening = useOpening(send.companyId, !!preview && needsOpening(preview.subject, preview.body))
  const personal = opening.values(preview?.lang)
  const box = preview?.body.includes("{line}") ? <OpeningBox key={send.companyId} opening={opening} isAr={isAr} /> : null
  if (preview && preview.lane.toLowerCase() === "whatsapp")
    return (
      <>
        <WaScreen
          lang={preview.lang}
          name={name}
          onBack={onClose}
          backLabel={t(slideCopy.back)}
          edit={{
            template: preview.body,
            save: async (body) => {
              const done = await editMessage(preview.variantId, body)
              onChange()
              return done.kept
            },
          }}
        >
          <Body text={fillMessage(preview.body, { school, video: preview.video?.url, ...personal })} t={t} />
        </WaScreen>
        {box ? <div className="shrink-0 p-3">{box}</div> : null}
      </>
    )
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">
          <bdi>{name}</bdi>
        </span>
        <span className="text-muted-foreground text-xs">{[detail, t(send.approved ? slideCopy.approved : queueCopy.waitsApproval)].filter(Boolean).join(" · ")}</span>
      </div>
      {preview ? <EmailPreview preview={preview} school={school} personal={personal} t={t} /> : <p className="text-muted-foreground text-sm">{t(copy.noPreview)}</p>}
      {box}
    </div>
  )
}
