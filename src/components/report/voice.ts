"use client"

import * as React from "react"

import { REPORT_LIMITS } from "./schema"

/** Opt-in voice note: MediaRecorder, max 60 s, nothing touched until the user taps record. */

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
] as const

/** First container the browser can record that the service accepts (webm / m4a). Pure: pass `isTypeSupported`. */
export function pickRecorderMime(
  isTypeSupported: (mime: string) => boolean
): string | null {
  return MIME_CANDIDATES.find((m) => isTypeSupported(m)) ?? null
}

export function isVoiceSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined" &&
    pickRecorderMime((m) => MediaRecorder.isTypeSupported(m)) !== null
  )
}

export interface VoiceNote {
  blob: Blob
  url: string
  seconds: number
}

type Phase = "idle" | "recording" | "denied"

export function useVoiceRecorder() {
  const [supported, setSupported] = React.useState(false)
  const [phase, setPhase] = React.useState<Phase>("idle")
  const [elapsed, setElapsed] = React.useState(0)
  const [note, setNote] = React.useState<VoiceNote | null>(null)
  const recorder = React.useRef<MediaRecorder | null>(null)
  const timer = React.useRef<ReturnType<typeof setInterval> | null>(null)

  // Capability is read after mount, so server and first client render agree (hidden).
  React.useEffect(() => setSupported(isVoiceSupported()), [])

  const release = React.useCallback(() => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    recorder.current?.stream.getTracks().forEach((t) => t.stop())
  }, [])

  const stop = React.useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop()
  }, [])

  const start = React.useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = pickRecorderMime((m) => MediaRecorder.isTypeSupported(m))
      if (!mimeType) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const rec = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 32_000,
      })
      const chunks: Blob[] = []
      const startedAt = Date.now()
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      rec.onstop = () => {
        release()
        const blob = new Blob(chunks, { type: mimeType.split(";")[0] })
        setNote((prev) => {
          if (prev) URL.revokeObjectURL(prev.url)
          return blob.size && blob.size <= REPORT_LIMITS.audio.maxBytes
            ? {
                blob,
                url: URL.createObjectURL(blob),
                seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
              }
            : null
        })
        setPhase("idle")
      }
      recorder.current = rec
      rec.start()
      setElapsed(0)
      setPhase("recording")
      timer.current = setInterval(() => {
        const seconds = Math.round((Date.now() - startedAt) / 1000)
        setElapsed(seconds)
        if (seconds >= REPORT_LIMITS.audio.maxSeconds) stop()
      }, 250)
    } catch {
      setPhase("denied")
    }
  }, [release, stop])

  const remove = React.useCallback(() => {
    setNote((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    setPhase("idle")
  }, [])

  // Closing the dialog mid-recording must not leave the microphone on.
  React.useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.stop()
      release()
    },
    [release]
  )

  return { supported, phase, elapsed, note, start, stop, remove }
}
