"use client"

// meeting — the invitation: one link for everyone. A person without Kun opens it in a browser; a teammate may paste it into
// the app. It is copied, written into WhatsApp (the person chooses who gets it) or mailed from their own mailbox.
import { useState } from "react"
import { MessageCircleIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { tr } from "../chat/config"
import { mailSend } from "../messages/actions"
import { useOffice } from "../office/state"
import { openUrl } from "../sales/actions"
import { copy, type Text } from "./config"
import { CopyGuestLink } from "./copylink"
import { addressesOf, inviteText, quickTitle, whatsappUrl } from "./pure"

export function InviteDialog({ lang, url, title, open, onOpenChange }: { lang: Locale; url: string; title: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = tr(lang === "ar")
  const from = useOffice().connectedList[0] ?? null
  const [line, setLine] = useState("")
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ text: Text; bad: boolean } | null>(null)
  const to = addressesOf(line)
  const name = title.trim() || quickTitle(lang)
  const failed = () => setSaid({ text: copy.inviteFailed, bad: true })

  async function send() {
    if (!from || !to.ok || busy) return
    setBusy(true)
    setSaid(null)
    try {
      await mailSend({ address: from, to: to.list, cc: [], subject: name, body: inviteText(name, url) })
      setLine("")
      setSaid({ text: copy.inviteSent, bad: false })
    } catch {
      failed()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogHeader>
          <DialogTitle>{t(copy.invite)}</DialogTitle>
          <DialogDescription>{t(copy.inviteHint)}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Input readOnly value={url} dir="ltr" aria-label={t(copy.inviteCopy)} onFocus={(e) => e.target.select()} />
          <CopyGuestLink url={url} isAr={lang === "ar"} />
          <Button type="button" variant="outline" onClick={() => void openUrl(whatsappUrl(inviteText(name, url))).catch(failed)}>
            <MessageCircleIcon aria-hidden />
            {t(copy.inviteWhatsapp)}
          </Button>
        </div>
        {from ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <Input value={line} onChange={(e) => setLine(e.target.value)} dir="ltr" placeholder={t(copy.inviteEmails)} aria-label={t(copy.inviteEmails)} />
            <Button type="submit" disabled={!to.ok || busy}>
              {t(busy ? copy.inviteSending : copy.inviteSend)}
            </Button>
          </form>
        ) : (
          <p className="text-muted-foreground text-sm">{t(copy.inviteNoMailbox)}</p>
        )}
        {said && (
          <p role={said.bad ? "alert" : "status"} className={said.bad ? "text-destructive text-sm" : "text-muted-foreground text-sm"}>
            {t(said.text)}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
