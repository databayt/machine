"use client"

// voice — Settings > Read aloud: one sentence at a time, recorded by the microphone path dictation uses and kept on this
// computer as the locked test set (read_aloud.rs). It shows no transcript and no score: a person who could see what Kun
// heard would record again until Kun got it right, and the test would measure nothing.
import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { Locale } from "@/components/local/config"

import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { startRecording, type Recording } from "./actions"
import { levelOf } from "./live-pure"
import { errorNameOf, micFaultOf, micFaultText, micOsOf } from "./mic-pure"
import { readClip, readEdit, readList, readLock, readSave } from "./read-actions"
import { READ, READ_MAX_MS, doneLine, nextOpen } from "./read-pure"
import type { ReadSet } from "./types"

type Phase = "idle" | "opening" | "recording" | "saving"

export default function ReadAloudContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = (w: { en: string; ar: string }) => (isAr ? w.ar : w.en)
  const inApp = useInMachine()
  const [set, setSet] = useState<ReadSet | null>(null)
  const [at, setAt] = useState(0)
  const [phase, setPhase] = useState<Phase>("idle")
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const recording = useRef<Recording | null>(null)
  const gone = useRef(false)
  const bar = useRef<HTMLSpanElement>(null)
  const player = useRef<AudioContext | null>(null)

  const hush = useCallback(() => {
    void player.current?.close().catch(() => {})
    player.current = null
  }, [])

  useEffect(() => {
    if (!inApp) return
    gone.current = false
    readList()
      .then((s) => {
        if (!s) return
        setSet(s)
        setAt(nextOpen(s.lines, -1) ?? 0)
      })
      .catch((e) => setError(String(e)))
    return () => {
      // Leaving the screen closes the microphone and throws the take away.
      gone.current = true
      void recording.current?.stop()
      recording.current = null
      hush()
    }
  }, [inApp, hush])

  const line = set?.lines[at]

  const stop = useCallback(async () => {
    const r = recording.current
    if (!r || !line) return
    recording.current = null
    setPhase("saving")
    try {
      const { pcm, sampleRate } = await r.stop()
      setSet(await readSave(line.id, pcm, sampleRate))
    } catch (e) {
      setError(String(e))
    } finally {
      setPhase("idle")
    }
  }, [line])

  // A microphone left on stops by itself.
  useEffect(() => {
    if (phase !== "recording") return
    const timer = setTimeout(() => void stop(), READ_MAX_MS)
    return () => clearTimeout(timer)
  }, [phase, stop])

  const start = async () => {
    hush()
    setError(null)
    setPhase("opening")
    try {
      const r = await startRecording((batch) => {
        let squares = 0
        for (const v of batch) squares += v * v
        if (bar.current) bar.current.style.width = `${Math.round(levelOf(squares, batch.length) * 100)}%`
      })
      if (gone.current) {
        void r.stop()
        return
      }
      recording.current = r
      setPhase("recording")
    } catch (e) {
      const name = errorNameOf(e)
      setError(micFaultText(micFaultOf(name), micOsOf(navigator.userAgent), isAr ? "ar" : "en", name))
      setPhase("idle")
    }
  }

  const listen = async () => {
    if (!line) return
    hush()
    setError(null)
    try {
      const ctx = new AudioContext()
      player.current = ctx
      const source = ctx.createBufferSource()
      source.buffer = await ctx.decodeAudioData(await readClip(line.id))
      source.connect(ctx.destination)
      source.start()
    } catch (e) {
      if (player.current) setError(String(e))
    }
  }

  const keep = async (job: () => Promise<ReadSet>) => {
    setError(null)
    try {
      setSet(await job())
      setDraft(null)
    } catch (e) {
      setError(String(e))
    }
  }

  const go = (to: number) => {
    hush()
    setError(null)
    setDraft(null)
    setAt(to)
  }

  const busy = phase !== "idle"
  const whole = !!set && set.lines.every((l) => l.recorded)

  return (
    <PageShell title={t(READ.title)}>
      {inApp === false && <OpenInMachine lang={lang} />}
      {set && line && (
        <div className="max-w-2xl space-y-6">
          <p className="text-muted-foreground text-sm">{set.locked ? t(READ.locked) : t(READ.about)}</p>
          <p className="text-muted-foreground flex items-center justify-between text-sm">
            <span>{doneLine(set.lines, isAr)}</span>
            {line.recorded && <span>{t(READ.recorded)}</span>}
          </p>
          {draft === null ? (
            <p lang={line.arabic ? "ar" : "en"} dir={line.arabic ? "rtl" : "ltr"} className="min-h-24 text-2xl leading-relaxed">
              {line.text}
            </p>
          ) : (
            <div className="space-y-2">
              <Textarea dir={line.arabic ? "rtl" : "ltr"} value={draft} onChange={(e) => setDraft(e.target.value)} className="text-lg" aria-label={t(READ.edit)} />
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={() => void keep(() => readEdit(line.id, draft))}>
                  {t(READ.save)}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  {t(READ.cancel)}
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {!set.locked && (
              <Button
                type="button"
                variant={phase === "recording" ? "destructive" : "default"}
                disabled={phase === "opening" || phase === "saving" || draft !== null}
                onClick={() => void (phase === "recording" ? stop() : start())}
              >
                {t(phase === "recording" ? READ.stop : line.recorded ? READ.again : READ.record)}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy || !line.recorded} onClick={() => void listen()}>
              {t(READ.listen)}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => go((at + set.lines.length - 1) % set.lines.length)}>
              {t(READ.back)}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => go((set.locked ? null : nextOpen(set.lines, at)) ?? (at + 1) % set.lines.length)}>
              {t(READ.next)}
            </Button>
            {!set.locked && draft === null && (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setDraft(line.text)}>
                {t(READ.edit)}
              </Button>
            )}
          </div>
          <div className="h-8" aria-live="polite">
            {phase === "recording" && (
              <div className="space-y-2">
                <p className="text-destructive text-sm">{t(READ.live)}</p>
                <span className="bg-muted block h-1 w-40 overflow-hidden rounded">
                  <span ref={bar} className="bg-destructive block h-full w-0" />
                </span>
              </div>
            )}
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
          {whole && !set.locked && (
            <div className="space-y-2">
              <p className="text-sm">{t(READ.finish)}</p>
              <Button type="button" variant="outline" disabled={busy} onClick={() => void keep(readLock)}>
                {t(READ.lock)}
              </Button>
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            {t(READ.stays)} <span dir="ltr">{set.folder}</span>
          </p>
        </div>
      )}
      {!set && error && <p className="text-destructive text-sm">{error}</p>}
    </PageShell>
  )
}
