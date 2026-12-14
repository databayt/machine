"use client"

// sales — Outreach > Line, the top block: which phone the line speaks as. Linked: one quiet row. Not linked: a number (or none, for a
// QR), a yes, then the code or QR, with the state read every few seconds until the bridge opens. The number is typed, never kept.
import { useCallback, useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Input } from "@/components/ui/input"

import { Dot, ErrorLine, Pill, useAction } from "../support/parts"
import { linePair, linePairState } from "./actions"
import { Ask } from "./ask"
import { lineCopy } from "./config"
import { codeText, mergePair, pairStep } from "./line-pure"
import { Num } from "./parts"
import type { LinePair } from "./types"

const POLL_MS = 4000

export function LinePairing({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [pair, setPair] = useState<LinePair | null>(null)
  const [number, setNumber] = useState("")
  const [asking, setAsking] = useState(false)
  const [unread, setUnread] = useState(false)
  const [empty, setEmpty] = useState(false)
  const run = useAction()
  const step = pair ? pairStep(pair) : null

  const read = useCallback(async () => {
    // A failed read keeps what is on screen; the line's own error already shows above.
    const next = await linePairState().catch(() => null)
    if (next) setPair((shown) => mergePair(shown, next))
    setUnread(!next)
  }, [])

  useEffect(() => {
    void read()
  }, [read])
  useEffect(() => {
    if (step !== "waiting") return
    const timer = setInterval(() => void read(), POLL_MS)
    return () => clearInterval(timer)
  }, [step, read])

  if (!pair)
    return unread ? (
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-destructive me-auto text-xs">{t(lineCopy.pairUnread)}</span>
        <Pill onClick={() => void read()}>{t(lineCopy.pairRetry)}</Pill>
      </div>
    ) : null
  const start = () => {
    setAsking(false)
    void run.run(async () => {
      setEmpty(false)
      const next = await linePair(number.trim() || null)
      setPair(next)
      setEmpty(pairStep(next) === "idle")
    })
  }
  return (
    <div className="flex flex-col gap-2">
      <ErrorLine error={run.error} />
      <div className="flex min-w-0 items-center gap-2">
        <Dot tone={step === "linked" ? "ok" : "run"} />
        <span className="me-auto text-xs">{t(lineCopy.pairTitle)}</span>
        <span className="text-muted-foreground text-xs">{t(step === "linked" ? lineCopy.pairLinked : lineCopy.pairNone)}</span>
      </div>
      {step === "linked" ? null : (
        <div className="flex min-w-0 items-center gap-2">
          <Input
            type="tel"
            dir="ltr"
            autoComplete="off"
            aria-label={t(lineCopy.pairNumber)}
            placeholder={t(lineCopy.pairNumber)}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            onKeyDown={(e) => {
              // Inside the chat box's form, Enter would send the form: it asks to link instead.
              if (e.key !== "Enter") return
              e.preventDefault()
              setAsking(true)
            }}
            className="h-8 min-w-0 flex-1"
          />
          <Pill disabled={run.busy} onClick={() => setAsking(true)}>
            {t(step === "waiting" ? lineCopy.pairAgain : lineCopy.pairStart)}
          </Pill>
        </div>
      )}
      {empty && step === "idle" ? <span className="text-destructive text-xs">{t(lineCopy.pairEmpty)}</span> : null}
      {step === "waiting" && pair.code ? (
        <div className="flex flex-col items-center gap-1">
          <Num className="text-2xl font-medium tracking-widest">{codeText(pair.code)}</Num>
          <span className="text-muted-foreground text-xs">{t(lineCopy.pairType)}</span>
        </div>
      ) : null}
      {step === "waiting" && !pair.code && pair.qr ? (
        <div className="flex flex-col items-center gap-1">
          {/* A data URL made by the bridge a moment ago: nothing for next/image to optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pair.qr} alt="QR" className="size-56 rounded-md bg-white p-2" />
          <span className="text-muted-foreground text-xs">{t(lineCopy.pairScan)}</span>
        </div>
      ) : null}
      <Ask open={asking} title={t(lineCopy.pairTitle)} text={t(lineCopy.pairAsk)} yes={t(lineCopy.yes)} no={t(lineCopy.cancel)} onNo={() => setAsking(false)} onYes={start} />
    </div>
  )
}
