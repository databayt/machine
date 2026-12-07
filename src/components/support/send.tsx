"use client"

// support — the two rows that act on the school for real: Send (a person's yes to one exact text, which the Mac then sends when it is
// free) and Apply (one proposed fix, shown as a dry run first). Bare, like CloseRow: no title, toolbar or links.
import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { approveSend, cancelSend, clearUnknownSend, fixApply, fixDry, fixProposal, previewSend } from "./actions"
import { copy } from "./config"
import { Muted, Pill, useAction, type T } from "./parts"
import { applyGate, errorWord, fixCountsLine, fixRefusalText, fixSentence, previewVerdict, sendErrorText, sendPhase, sendReasonText } from "./pure"
import type { Case, FixApplied, FixDry, FixView, SendMeta, SendPreview } from "./types"

const L = (lang: Locale): "ar" | "en" => (lang === "ar" ? "ar" : "en")

/** An action's failure as the sentence for its word (never the script's own message). */
function Failure({ error, lang }: { error: string | null; lang: Locale }) {
  if (!error) return null
  return (
    <p dir="auto" className="text-destructive line-clamp-3 text-xs">
      {sendErrorText(errorWord(error), L(lang))}
    </p>
  )
}

/**
 * A WhatsApp case at the send stage: Send shows the exact text and the chat, Confirm approves that text (its hash), and the Mac
 * sends it once you have been away for two minutes. Report and chatbot cases never come here (their send delivers at once).
 */
export function SendRow({ c, meta, now, lang, t, onChange }: { c: Case; meta: SendMeta | null; now: number; lang: Locale; t: T; onChange: () => void }) {
  const l = L(lang)
  const phase = sendPhase(meta, now)
  const [preview, setPreview] = useState<SendPreview | null>(null)
  const [changed, setChanged] = useState(false)
  const [asking, setAsking] = useState(false)
  const act = useAction()

  const look = () =>
    void act.run(async () => {
      setPreview(await previewSend(c.id))
      onChange()
    })

  const confirm = (p: SendPreview) =>
    void act.run(async () => {
      try {
        await approveSend(c.id, p.hash)
        setPreview(null)
        setChanged(false)
        onChange()
      } catch (e) {
        // The draft was edited after the preview: say so, and show the new text to confirm again.
        if (errorWord(e) !== "changed") throw e
        setChanged(true)
        setPreview(await previewSend(c.id))
      }
    })

  if (phase === "approved" || phase === "sending")
    return (
      <div className="flex flex-col gap-2">
        <Muted className="text-xs">{t(phase === "sending" ? copy.sendNow : copy.sendApproved)}</Muted>
        {phase === "approved" && (
          <div>
            <Pill
              disabled={act.busy}
              onClick={() =>
                void act.run(async () => {
                  await cancelSend(c.id)
                  onChange()
                })
              }
            >
              {t(copy.takeBack)}
            </Pill>
          </div>
        )}
        <Failure error={act.error} lang={lang} />
      </div>
    )

  if (phase === "unknown")
    return (
      <div className="flex flex-col gap-2">
        <p dir="auto" className="text-destructive text-sm">
          {t(copy.sendUnknown)}
        </p>
        {asking ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{t(copy.clearAsk)}</span>
            <Pill
              variant="default"
              disabled={act.busy}
              onClick={() =>
                void act.run(async () => {
                  await clearUnknownSend(c.id)
                  setAsking(false)
                  onChange()
                })
              }
            >
              {t(copy.clearYes)}
            </Pill>
            <Pill variant="ghost" disabled={act.busy} onClick={() => setAsking(false)}>
              {t(copy.cancel)}
            </Pill>
          </span>
        ) : (
          <div>
            <Pill onClick={() => setAsking(true)}>{t(copy.lookedAtGroup)}</Pill>
          </div>
        )}
        <Failure error={act.error} lang={lang} />
      </div>
    )

  if (!preview)
    return (
      <div className="flex flex-col gap-2">
        <div>
          <Pill variant="default" disabled={act.busy} onClick={look}>
            {act.busy ? t(copy.sendChecking) : t(copy.send)}
          </Pill>
        </div>
        <Failure error={act.error} lang={lang} />
      </div>
    )

  const verdict = previewVerdict(preview)
  return (
    <div className="flex flex-col gap-3">
      {changed && (
        <p dir="auto" className="text-sm">
          {sendErrorText("changed", l)}
        </p>
      )}
      {preview.chatTitle && (
        <p dir="auto" className="text-muted-foreground text-xs">
          {t(copy.sendTo)}: {preview.chatTitle}
        </p>
      )}
      <p dir="auto" className="bg-muted/60 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl p-3 text-sm leading-relaxed">
        {preview.text}
      </p>
      {verdict.reason && (
        <p dir="auto" className={"text-xs " + (verdict.warn ? "text-destructive" : "text-muted-foreground")}>
          {verdict.canConfirm && verdict.warn ? `${t(copy.sendWaits)} ` : ""}
          {sendReasonText(verdict.reason, l)}
        </p>
      )}
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{t(copy.sendQuestion)}</span>
        <Pill variant="default" disabled={act.busy || !verdict.canConfirm} onClick={() => confirm(preview)}>
          {act.busy ? t(copy.sendApproving) : t(copy.sendConfirm)}
        </Pill>
        <Pill
          variant="ghost"
          disabled={act.busy}
          onClick={() => {
            setPreview(null)
            setChanged(false)
          }}
        >
          {t(copy.cancel)}
        </Pill>
      </span>
      <Failure error={act.error} lang={lang} />
    </div>
  )
}

/**
 * The fix the loop proposed for a case, only when its file is there and valid. Check runs the dry run and says what will change;
 * Apply (with that dry run's own hash) only while the school's quiet hours are over and no class is live.
 */
export function ApplyRow({ c, lang, t, onChange }: { c: Case; lang: Locale; t: T; onChange: () => void }) {
  const l = L(lang)
  const [fix, setFix] = useState<FixView | null>(null)
  const [dry, setDry] = useState<FixDry | null>(null)
  const [done, setDone] = useState<FixApplied | null>(null)
  const act = useAction()

  useEffect(() => {
    setDry(null)
    setDone(null)
  }, [c.id])
  useEffect(() => {
    if (c.stage === "done") return
    let live = true
    void fixProposal(c.id).then((f) => live && setFix(f))
    return () => {
      live = false
    }
  }, [c.id, c.stage, c.updatedAt])

  if (!fix || c.stage === "done") return null
  const shown = dry?.fix ?? fix
  const gate = dry ? applyGate(dry) : null
  const firstLogin = shown.verb === "first-login"

  if (done?.ok)
    return (
      <div className="flex flex-col gap-1">
        <p dir="auto" className="text-sm">
          {t(copy.fixDone)}
        </p>
        {firstLogin && done.pinStored && <Muted className="text-xs">{t(copy.fixPinSaved)}</Muted>}
      </div>
    )

  const check = () =>
    void act.run(async () => {
      setDone(null)
      setDry(await fixDry(c.id))
    })

  return (
    <div className="flex flex-col gap-2">
      {!dry ? (
        <div>
          <Pill disabled={act.busy} onClick={check}>
            {act.busy ? t(copy.fixChecking) : t(copy.fixCheck)}
          </Pill>
        </div>
      ) : (
        <>
          {dry.ok && (
            <>
              <p dir="auto" className="text-sm">
                {fixSentence(shown, l)}
              </p>
              {fixCountsLine(dry, l) && (
                <Muted className="text-xs">
                  <span dir="auto">{fixCountsLine(dry, l)}</span>
                </Muted>
              )}
              {firstLogin && <Muted className="text-xs">{t(copy.fixPinWill)}</Muted>}
            </>
          )}
          {gate && !gate.ok && (
            <p dir="auto" className={"text-xs " + (gate.why === "refused" ? "text-destructive" : "text-muted-foreground")}>
              {gate.why === "window" ? t(copy.fixWindow) : gate.why === "live" ? t(copy.fixLive).replace("{n}", String(dry.liveClasses)) : fixRefusalText(dry.refused, l)}
            </p>
          )}
          {done && !done.ok && (
            <p dir="auto" className="text-destructive text-xs">
              {fixRefusalText(done.refused, l)}
            </p>
          )}
          <span className="flex flex-wrap items-center gap-2">
            <Pill
              variant="default"
              disabled={act.busy || !gate?.ok}
              onClick={() =>
                gate?.ok &&
                void act.run(async () => {
                  const r = await fixApply(c.id, gate.hash)
                  setDone(r)
                  if (r.ok) onChange()
                })
              }
            >
              {act.busy ? t(copy.fixApplying) : t(copy.fixApply)}
            </Pill>
            <Pill
              variant="ghost"
              disabled={act.busy}
              onClick={() => {
                setDry(null)
                setDone(null)
              }}
            >
              {t(copy.cancel)}
            </Pill>
          </span>
        </>
      )}
      <Failure error={act.error} lang={lang} />
    </div>
  )
}
