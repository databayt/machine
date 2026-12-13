"use client"

import { useEffect, useRef, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { DownloadIcon, LoaderIcon, MicIcon, SquareIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { onVoiceFresh } from "@/lib/fresh"
import type { Locale } from "@/components/local/config"
import { downloadModel, transcribe, voiceClean, voiceStatus } from "./actions"
import { startLiveRecording, type LiveRecording } from "./live"
import { logTiming, markText } from "./timing"
import type { ModelEvent, VoiceStatus } from "./types"

interface VoiceButtonProps {
  lang: Locale
  /** The dictation, finished: fixed words and (for a department that may) a model's cleanup. Never sent by itself. */
  onTranscript: (text: string) => void
  className?: string
  /** What the chat is about: leads the speech hotwords, picks the cleanup's department. */
  context?: { dept?: string; repo?: string; sub?: string; block?: string; private?: boolean }
  /** The live grey draft while recording; null when it is over. */
  onDraft?: (text: string | null) => void
  /** The deterministic fix of the final text (gate dictionary, known terms); runs before the model cleanup. */
  polish?: (text: string) => string
  /** Recording starts (the press): the composer notes where the caret is, so the words land there. */
  onBegin?: () => void
  /** The model cleanup, later and only when it changed the words: `heard` is what `onTranscript` got. */
  onCleaned?: (heard: string, cleaned: string) => void
}

type Phase = "idle" | "recording" | "working" | "downloading"
type Mode = Phase | "starting"

/** A press longer than this is hold-to-talk (stops on release); a shorter one is a tap (stops on the next tap). */
const HOLD_MS = 300

/**
 * One button, three ways to talk. Press and hold: it records while held. Tap: it records until the next tap.
 * Hold ⌥Space in the composer of the same form: it records while held. Esc cancels and discards. Enter/Space on the
 * focused button toggles. Transcribes locally with whisper; the first use downloads the speech model. Disabled
 * outside the machine app.
 */
/** ⌥Space is a Mac key; elsewhere Alt+Space belongs to the window. */
const IS_MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent)

export function VoiceButton({ lang, onTranscript, className, context, onDraft, polish, onBegin, onCleaned }: VoiceButtonProps) {
  const isAr = lang === "ar"
  const [available, setAvailable] = useState(false)
  const [status, setStatus] = useState<VoiceStatus | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const recording = useRef<LiveRecording | null>(null)
  const mode = useRef<Mode>("idle")
  const pending = useRef<"finish" | "cancel" | null>(null) // asked to stop while the microphone was still opening
  const downAt = useRef<number | null>(null)
  const keyHold = useRef(false)
  const draft = useRef<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const api = useRef({ begin: async () => {}, finish: async () => {}, cancel: async () => {} })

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

  // The microphone and the draft loop stop with the button (the composer can be swapped while recording).
  useEffect(
    () => () => {
      const rec = recording.current
      recording.current = null
      mode.current = "idle"
      void rec?.stop().catch(() => {})
    },
    [],
  )

  // ⌥Space held in the composer talks; Esc while recording cancels (and closes nothing else).
  useEffect(() => {
    const inComposer = () => {
      const form = button.current?.closest("form")
      const at = document.activeElement
      return !!form && !!at && form.contains(at) && at instanceof HTMLTextAreaElement
    }
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mode.current !== "idle" && mode.current !== "working" && mode.current !== "downloading") {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        keyHold.current = false
        void api.current.cancel()
        return
      }
      // Mac only: on Windows Alt+Space opens the window menu.
      if (e.code === "Space" && e.altKey && IS_MAC && (keyHold.current || inComposer())) {
        e.preventDefault()
        if (!keyHold.current && mode.current === "idle") {
          keyHold.current = true
          void api.current.begin()
        }
      }
    }
    const release = () => {
      if (!keyHold.current) return
      keyHold.current = false
      void api.current.finish()
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === "Alt") release()
    }
    window.addEventListener("keydown", down, true)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", release)
    return () => {
      window.removeEventListener("keydown", down, true)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", release)
    }
  }, [])

  const t = {
    off: isAr ? "الصوت يعمل داخل تطبيق كن فقط" : "Voice works inside the Kun app only",
    notBuilt: isAr ? "الصوت غير مفعّل في هذا الإصدار" : "Voice is not built into this version",
    download: isAr ? `نزّل نموذج الصوت (${status?.model_mb ?? 141} م.ب)` : `Download the speech model (${status?.model_mb ?? 141} MB)`,
    talk: isAr ? "اضغط أو اضغط مطولاً للتحدث" : "Tap or hold to talk",
    stop: isAr ? "اضغط للإيقاف" : "Tap to stop",
    working: isAr ? "جارٍ التحويل…" : "Transcribing…",
  }

  async function fetchModel() {
    setPhase("downloading")
    setError(null)
    try {
      await downloadModel((e: ModelEvent) => setProgress(e.kind === "downloading" ? e.percent : e.kind === "ready" ? 100 : null))
      setStatus(await voiceStatus())
    } catch (e) {
      setError(String(e))
    } finally {
      setPhase("idle")
      setProgress(null)
    }
  }

  function showDraft(d: string | null) {
    draft.current = d
    onDraft?.(d)
  }

  async function begin() {
    if (mode.current !== "idle" || !available || !status?.built || !status.model_ready) return
    setError(null)
    mode.current = "starting"
    pending.current = null
    performance.mark("voice-press")
    onBegin?.()
    try {
      const rec = await startLiveRecording({ lang, context: context ?? {}, onDraft: showDraft })
      if (mode.current !== "starting") {
        void rec.stop().catch(() => {}) // unmounted while the microphone opened
        return
      }
      recording.current = rec
      setMode("recording")
    } catch {
      mode.current = "idle"
      pending.current = null
      setError(isAr ? "تعذّر الوصول إلى الميكروفون — اسمح به من إعدادات النظام." : "Cannot reach the microphone — allow it in system settings.")
      return
    }
    const asked = pending.current
    pending.current = null
    if (asked === "finish") await finish()
    else if (asked === "cancel") await cancel()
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
    setMode("working")
    showDraft(`${draft.current ?? ""}…`)
    try {
      const { pcm, sampleRate } = await rec.stop()
      recording.current = null
      // One pass over the whole clip, on the more accurate model when it is on disk.
      const small = status?.models?.some((m) => m.id === "small" && m.ready) ? ("small" as const) : undefined
      const result = await transcribe(pcm, sampleRate, { lang, model: small, ...context })
      if (result.text) {
        const fixed = polish ? polish(result.text) : result.text
        onTranscript(fixed) // the words are in the box now; the cleanup never holds the button
        markText({ lang: result.language, model: small ?? "base", audioMs: (pcm.length / sampleRate) * 1000 })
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
    if (changed) onCleaned?.(fixed, cleaned!)
    performance.mark("voice-cleaned")
    logTiming(changed)
  }

  /** Esc: stop the microphone, throw the clip away, no transcript. */
  async function cancel() {
    if (mode.current === "starting") {
      pending.current = "cancel"
      return
    }
    const rec = recording.current
    if (mode.current !== "recording" || !rec) return
    recording.current = null
    showDraft(null)
    setMode("idle")
    await rec.stop().catch(() => {})
  }

  api.current = { begin, finish, cancel }

  const needsModel = available && status?.built && !status.model_ready
  const disabled = !available || status?.built === false || phase === "working" || phase === "downloading"
  const label = !available ? t.off : status?.built === false ? t.notBuilt : needsModel ? t.download : phase === "recording" ? t.stop : phase === "working" ? t.working : t.talk

  // Sits inside the composer's pill like mkan's mic; progress and errors float above it, not in the pill.
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40",
          phase === "recording" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          className
        )}
        ref={button}
        disabled={disabled}
        title={label}
        aria-label={label}
        aria-pressed={phase === "recording"}
        onPointerDown={(e) => {
          if (e.button !== 0 || needsModel) return
          if (mode.current !== "idle") {
            downAt.current = null // the next tap ends a tap-started recording
            void finish()
            return
          }
          downAt.current = performance.now()
          e.currentTarget.setPointerCapture?.(e.pointerId)
          void begin()
        }}
        onPointerUp={() => {
          const at = downAt.current
          downAt.current = null
          if (at !== null && performance.now() - at > HOLD_MS) void finish() // held: release stops; a tap keeps going
        }}
        onPointerCancel={() => {
          const at = downAt.current
          downAt.current = null
          if (at !== null && performance.now() - at > HOLD_MS) void finish()
        }}
        onClick={(e) => {
          if (needsModel) void fetchModel()
          else if (e.detail === 0) void (mode.current === "idle" ? begin() : finish()) // Enter / Space on the focused button
        }}
      >
        {phase === "working" || phase === "downloading" ? (
          <LoaderIcon className="size-5 animate-spin" aria-hidden />
        ) : phase === "recording" ? (
          <SquareIcon className="size-3.5 animate-pulse fill-current" aria-hidden />
        ) : needsModel ? (
          <DownloadIcon className="size-5" aria-hidden />
        ) : (
          <MicIcon className="size-[22px]" aria-hidden />
        )}
      </button>
      {phase === "downloading" && progress !== null && (
        <span className="absolute bottom-full end-0 mb-2 rounded-lg border bg-background px-2 py-1 text-xs text-muted-foreground shadow-sm" dir="ltr">{progress}%</span>
      )}
      {error && (
        <span role="alert" className="absolute bottom-full end-0 mb-2 w-56 rounded-lg border bg-background px-2 py-1 text-xs text-destructive shadow-sm">{error}</span>
      )}
    </span>
  )
}

export default VoiceButton
