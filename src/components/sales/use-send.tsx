"use client"

// sales — WhatsApp, then Mark sent: the same two buttons on a follow-up row and on a wave's school.
import { useState } from "react"

import { Button } from "@/components/ui/button"

import { ErrorLine, useAction, type T } from "../support/parts"
import { logTouch, openWhatsapp } from "./actions"
import { copy } from "./config"
import { WhatsappIcon, small } from "./parts"
import { sentTarget } from "./show"

/** WhatsApp, then Mark sent: the app opens the chat with the approved text; sending is the person's, the app only records it. */
export function useSend(companyId: string, t: T, onChange: () => void) {
  const wa = useAction()
  const sent = useAction()
  // After a wave text was opened, "Mark sent" waits for the person.
  const [target, setTarget] = useState<{ wave: string; touch: number | null } | null>(null)
  const [recorded, setRecorded] = useState(false)
  const [bare, setBare] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const button = target ? (
    <Button
      type="button"
      size="sm"
      className={small}
      disabled={sent.busy}
      onClick={() =>
        void sent.run(async () => {
          await logTouch(companyId, "sent", { wave: target.wave, touch: target.touch })
          setTarget(null)
          setRecorded(true)
          onChange()
        })
      }
    >
      {t(copy.markSent)}
    </Button>
  ) : (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="size-7 rounded-full"
      aria-label={t(copy.openWhatsapp)}
      title={t(copy.openWhatsapp)}
      disabled={wa.busy}
      onClick={() =>
        void wa.run(async () => {
          const o = await openWhatsapp(companyId)
          setTarget(sentTarget(o))
          setBare(!o.withText)
          setRenderError(o.renderError)
          setRecorded(false)
        })
      }
    >
      <WhatsappIcon className="size-[18px]" />
    </Button>
  )
  const status = (
    <>
      {recorded ? <span className="text-muted-foreground text-xs">{t(copy.sentRecorded)}</span> : null}
      {bare && !target && !renderError ? <span className="text-muted-foreground text-xs">{t(copy.openedBare)}</span> : null}
      <ErrorLine error={wa.error ?? sent.error ?? renderError} />
    </>
  )
  return { button, status }
}
