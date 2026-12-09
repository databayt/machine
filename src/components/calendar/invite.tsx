"use client"

// calendar — the invitation card the mail reader shows for a message that carries an `.ics`.
// Title, time, organizer, and Accept / Maybe / Decline. An answer is our own PARTSTAT on our copy,
// put back to the server, which sends the reply; this component sends no mail.
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

import { calInvite, calRsvp } from "./actions"
import { copy } from "./config"
import { errorText, whenText } from "./words"
import { localZone } from "./zone"
import type { Answer, Invite } from "./types"

/** The page's language, as the shell set it on <html>. */
function usePageLang(): string {
  const [lang, setLang] = useState("en")
  useEffect(() => setLang(document.documentElement.lang === "ar" ? "ar" : "en"), [])
  return lang
}

const ANSWERS = ["accepted", "tentative", "declined"] as const

export function InviteCard({ ics, address }: { ics: string; address: string }): React.JSX.Element | null {
  const lang = usePageLang()
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const tz = useMemo(localZone, [])
  const [invite, setInvite] = useState<Invite | null>(null)
  const [mine, setMine] = useState<Answer | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    let live = true
    setInvite(null)
    setSent(false)
    setError(null)
    calInvite(address, ics).then((i) => {
      if (!live) return
      setInvite(i)
      setMine(i?.mine ?? null)
    })
    return () => {
      live = false
    }
  }, [ics, address])

  if (!invite) return null

  const cancelled = invite.method === "CANCEL"
  // Only a request is answered; a reply or a published event is shown as it is.
  const askable = invite.invited && !cancelled && (invite.method === "REQUEST" || invite.method === "")

  async function answer(a: Answer) {
    setBusy(true)
    setError(null)
    setSent(false)
    try {
      const done = await calRsvp(address, invite!.uid, a, ics)
      setMine(done.mine ?? a)
      setSent(true)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label={t(copy.invitation)} dir={isAr ? "rtl" : "ltr"} className="bg-muted/50 flex flex-col gap-2 rounded-xl border p-4 text-sm">
      <p className="text-muted-foreground text-xs">{t(copy.invitation)}</p>
      <p className={cn("text-base font-medium", cancelled && "line-through")} dir="auto">
        {invite.title || t(copy.noTitle)}
      </p>
      <p>{whenText(invite, tz, lang, t(copy.allDay))}</p>
      {invite.location && (
        <p dir="auto">
          <span className="text-muted-foreground me-2">{t(copy.location)}</span>
          {invite.location}
        </p>
      )}
      {invite.organizer && (
        <p dir="auto">
          <span className="text-muted-foreground me-2">{t(copy.organizer)}</span>
          {invite.organizer.name.trim() || invite.organizer.addr}
        </p>
      )}
      {cancelled && <p className="text-destructive">{t(copy.invitationCancelled)}</p>}
      {!cancelled && !invite.invited && invite.method === "REQUEST" && <p className="text-muted-foreground">{t(copy.notInvited)}</p>}
      {askable && (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {ANSWERS.map((a) => (
            <Button key={a} size="sm" variant={mine === a ? "default" : "outline"} disabled={busy} onClick={() => answer(a)}>
              {t(a === "accepted" ? copy.accept : a === "tentative" ? copy.tentative : copy.decline)}
            </Button>
          ))}
          {sent && (
            <span role="status" className="text-muted-foreground text-xs">
              {t(copy.answerSent)}
            </span>
          )}
        </div>
      )}
      {error !== null && (
        <p role="alert" className="text-destructive">
          {t(errorText(error))}
        </p>
      )}
    </section>
  )
}
