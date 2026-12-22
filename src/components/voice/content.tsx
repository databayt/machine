"use client"

import { useEffect, useRef, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"

import { onVoiceFresh } from "@/lib/fresh"
import type { Locale } from "@/components/local/config"
import { downloadModel, transcribe, voiceClean, voiceCleanReady, voiceStatus, voiceWarm } from "./actions"
import type { Snapshot } from "./hold-pure"
import { errorNameOf, micFaultOf, micFaultText, micOsOf } from "./mic-pure"
import { startLiveRecording, type LiveRecording } from "./live"
import { logTiming, markText, measured } from "./timing"
import type { ModelEvent, VoiceStatus } from "./types"
import { useVoiceKeys, type VoiceKeys } from "./use-voice-keys"

interface VoiceDictationProps {
  lang: Locale
  /** The dictation, finished: fixed words and (for a department that may) a model's cleanup. Never sent by itself. */
  onTranscript: (text: string) => void
  /** What the chat is about: leads the speech hotwords, picks the cleanup's department. */
  context?: { dept?: string; repo?: string; sub?: string; block?: string; private?: boolean }
  /** The live grey draft while recording; null when it is over. */
  onDraft?: (text: string | null) => void
  /** The deterministic fix of the final text (gate dictionary, known terms); runs before the model cleanup. */
  polish?: (text: string) => string
  /** Recording starts: the composer notes where the caret is, so the words land there. A held Space passes the box as it was before it. */
  onBegin?: (before?: Snapshot) => void
  /** Puts the box back as it was before a held Space typed into it. */
  onUntype?: (before: Snapshot) => void
  /** The model cleanup, later and only when it changed the words: `heard` is what `onTranscript` got. */
  onCleaned?: (heard: string, cleaned: string) => void
}

type Phase = "idle" | "recording" | "working" | "downloading"
type Mode = Phase | "starting"

/**
 * Dictation with no button: the keys of `useVoiceKeys` while the composer of the same form has the keyboard. Hold
 * Space, it records while held, and the text waits for Enter; Esc cancels and discards. Transcribes locally with
 * whisper; the first hold downloads the speech model. Nothing outside the machine app. It draws only what has no
 * place in the box: the download and an error.
 */
export function VoiceDictation({ lang, onTranscript, context, onDraft, polish, onBegin, onUntype, onCleaned }: VoiceDictationProps) {
  const isAr = lang === "ar"
  const [available, setAvailable] = useState(false)
  const [status, setStatus] = useState<VoiceStatus | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const recording = useRef<LiveRecording | null>(null)
  const mode = useRef<Mode>("idle")
  const pending = useRef<"finish" | "cancel" | null>(null) // asked to stop while the microphone was still opening
  const discarded = useRef(false) // Esc while the transcript was on its way
  const draft = useRef<string | null>(null)
  const anchor = useRef<HTMLSpanElement>(null)
  const written = useRef(0)
  const take = useRef("") // the dictation that is recording, for its early text
  const primed = useRef<Promise<LiveRecording> | null>(null) // a microphone opened before the hold is certain
  const keys = useRef<VoiceKeys>({ ready: () => false, open: () => false, written: () => 0, untype: () => {}, begin: async () => {}, finish: async () => {}, cancel: () => false, prime: () => {}, unprime: () => {} })
  useVoiceKeys(anchor, keys)

  const setMode = (m: Mode) => {
    mode.current = m
    if (m !== "starting") setPhase(m)
  }

  useEffect(() => {
    if (!isTauri()) return
    setAvailable(true)
    voiceStatus().then(setStatus).catch((e) => setError(String(e)))
    return onVoiceFresh(setStatus)
  }, [])

  // The microphone and the draft loop stop with this (the composer can be swapped while recording).
  useEffect(
    () => () => {
      const rec = recording.current
      recording.current = null
      mode.current = "idle"
      void rec?.stop().catch(() => {})
      unprime()
    },
    [],
  )

  const listening = isAr ? "أستمع…" : "Listening…"

  async function fetchModel() {
    setMode("downloading")
    setError(null)
    try {
      await downloadModel((e: ModelEvent) => setProgress(e.kind === "downloading" ? e.percent : e.kind === "ready" ? 100 : null))
      setStatus(await voiceStatus())
    } catch (e) {
      setError(String(e))
    } finally {
      setMode("idle")
      setProgress(null)
    }
  }

  function showDraft(d: string | null) {
    draft.current = d
    onDraft?.(d)
  }

  // A missing model is still "able": the first hold downloads it.
  const able = () => available && !!status?.built
  const ready = () => mode.current === "idle" && able()
  const open = () => (mode.current === "idle" || mode.current === "working") && able()

  const smallModel = () => (status?.models?.some((m) => m.id === "small" && m.ready) ? ("small" as const) : undefined)

  /** A microphone and its draft loop. Drafts count only once the recording is being shown. */
  function record() {
    performance.mark("voice-press")
    void voiceWarm(smallModel()).catch(() => {}) // the models load while the person is still talking
    const id = (take.current = crypto.randomUUID())
    return startLiveRecording({
      lang,
      context: context ?? {},
      onDraft: (d) => {
        if (mode.current !== "idle") showDraft(d)
      },
      onPause: (pcm, rate) => transcribe(pcm, rate, { lang, model: smallModel(), ...context, early: id }),
    })
  }

  function prime() {
    if (primed.current || !ready() || !status?.model_ready) return
    primed.current = record()
    primed.current.catch(() => {}) // `begin` reports it
  }

  function unprime() {
    const p = primed.current
    primed.current = null
    void p?.then((rec) => rec.stop()).catch(() => {})
  }

  async function begin(before?: Snapshot) {
    if (!ready()) return
    if (before) onUntype?.(before)
    if (!status?.model_ready) return void fetchModel()
    setError(null)
    mode.current = "starting"
    pending.current = null
    discarded.current = false
    onBegin?.(before)
    if (context?.dept) void voiceCleanReady(context.dept).catch(() => {}) // here and not in `prime`: a tapped Space starts nothing
    try {
      const opening = primed.current ?? record()
      primed.current = null
      const rec = await opening
      if (mode.current !== "starting") {
        void rec.stop().catch(() => {}) // unmounted while the microphone opened
        return
      }
      recording.current = rec
      setMode("recording")
      showDraft(draft.current ?? "") // the bar is at the cursor before the first words
    } catch (err) {
      mode.current = "idle"
      pending.current = null
      const name = errorNameOf(err)
      setError(micFaultText(micFaultOf(name), micOsOf(navigator.userAgent), isAr ? "ar" : "en", name))
      return
    }
    const asked = pending.current
    pending.current = null
    if (asked === "finish") await finish()
    else if (asked === "cancel") cancel()
  }

  /** Stop, transcribe the whole clip, deliver it. While it runs the grey draft ends in "…". */
  async function finish() {
    if (mode.current === "starting") {
      pending.current = "finish"
      return
    }
    const rec = recording.current
    if (mode.current !== "recording" || !rec) return
    performance.mark("voice-release")
    // Read now: the next recording sets these marks again.
    const opened = { micMs: measured("voice-press", "voice-first-chunk"), draftMs: measured("voice-press", "voice-draft") }
    setMode("working")
    showDraft(`${draft.current ?? ""}…`)
    try {
      const { pcm, sampleRate } = await rec.stop()
      recording.current = null
      performance.mark("voice-stopped")
      // One pass over the whole clip, on the more accurate model when it is on disk.
      const small = smallModel()
      const result = await transcribe(pcm, sampleRate, { lang, model: small, ...context, take: take.current })
      if (result.text && !discarded.current) {
        const fixed = polish ? polish(result.text) : result.text
        written.current++
        onTranscript(fixed) // the words are in the box now; the cleanup never holds the button
        markText({ lang: result.language, model: small ?? "base", audioMs: (pcm.length / sampleRate) * 1000, ...opened, stoppedMs: measured("voice-release", "voice-stopped"), decodeMs: result.millis, early: result.early })
        // A private department keeps the deterministic text (voiceClean answers null).
        if (context?.dept) void cleanUp(fixed, context.dept)
        else logTiming(false)
      }
    } catch (e) {
      setError(String(e))
    } finally {
      showDraft(null)
      setMode("idle")
    }
  }

  /** The model cleanup in the background; the composer decides whether the swap is safe. */
  async function cleanUp(fixed: string, dept: string) {
    const cleaned = await voiceClean(fixed, dept).catch(() => null)
    const changed = !!cleaned?.trim() && cleaned.trim() !== fixed.trim()
    if (changed) {
      written.current++
      onCleaned?.(fixed, cleaned!)
    }
    performance.mark("voice-cleaned")
    logTiming(changed)
  }

  /** Esc: stop the microphone and throw the clip away, or drop the transcript still on its way. */
  function cancel(): boolean {
    if (mode.current === "starting") {
      pending.current = "cancel"
      return true
    }
    if (mode.current === "working" && !discarded.current) {
      discarded.current = true
      showDraft(null)
      return true
    }
    const rec = recording.current
    if (mode.current !== "recording" || !rec) return false
    recording.current = null
    showDraft(null)
    setMode("idle")
    void rec.stop().catch(() => {})
    return true
  }

  keys.current = { ready, open, written: () => written.current, untype: (b) => onUntype?.(b), begin, finish, cancel, prime, unprime }

  const bubble = "absolute bottom-full end-0 mb-2 rounded-lg border bg-background px-2 py-1 text-xs shadow-sm"
  return (
    <span ref={anchor} className="relative w-0 self-end">
      <span role="status" className="sr-only">{phase === "recording" ? listening : ""}</span>
      {phase === "downloading" && (
        <span className={`${bubble} whitespace-nowrap text-muted-foreground`}>
          {isAr ? "تنزيل نموذج الصوت" : "Downloading the speech model"} <bdi dir="ltr">{progress ?? 0}%</bdi>
        </span>
      )}
      {error && (
        <span role="alert" className={`${bubble} w-56 text-destructive`}>{error}</span>
      )}
    </span>
  )
}

export default VoiceDictation
