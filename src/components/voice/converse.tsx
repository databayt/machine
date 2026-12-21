"use client"

// voice — live voice mode: a full-window bare screen. The orb, a status line, mute and end; the words go to the chat behind it, not on screen.
// Mount it to start talking, unmount (or press end / Esc) to stop. Outside the machine app it renders nothing.
import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { MicIcon, MicOffIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { downloadModel, voiceStatus } from "./actions"
import { converseChat, converseInterrupt, converseMute, converseSound, converseStart, converseStop } from "./converse-actions"
import { createSpeaker, startMic, type Mic, type Speaker } from "./converse-audio"
import { ensureModel, fetchLabel, type ModelFetch } from "./converse-model"
import { START, chatSignature, finalLines, initialState, reduce, screenOf, type ConverseEvent, type ConverseLine } from "./converse-pure"
import { errorNameOf, micFaultOf, micFaultText, micOsOf, type MicFault } from "./mic-pure"
import { Orb, type OrbMode } from "./orb"

const t = {
  listening: { en: "Listening", ar: "أستمع" },
  thinking: { en: "Thinking", ar: "أفكّر" },
  speaking: { en: "Tap the orb to interrupt", ar: "المس الدائرة للمقاطعة" },
  starting: { en: "Starting…", ar: "جارٍ البدء…" },
  fetching: { en: "Downloading the speech model", ar: "تنزيل نموذج الصوت" },
  silent: { en: "I can't hear you. Check the microphone.", ar: "لا أسمعك. تحقق من الميكروفون." },
  mute: { en: "Mute microphone", ar: "كتم الميكروفون" },
  unmute: { en: "Unmute microphone", ar: "إلغاء كتم الميكروفون" },
  end: { en: "End", ar: "إنهاء" },
  interrupt: { en: "Interrupt", ar: "مقاطعة" },
}

export interface ConverseProps {
  lang: Locale
  /** What the chat is about: the department leads the brain's context, the repo too. */
  dept?: string
  repo?: string
  /** The selected sub-department and block: the narrowest context, searched first. */
  sub?: string
  block?: string
  /**
   * The messages of the chat on screen, read at call time (null while the chat is private). Read at the start, then every 3 s
   * while the conversation is open. No getter: nothing of a chat is sent.
   */
  chat?: () => { role: "user" | "assistant"; text: string }[] | null
  /** Why this is the Kun voice and not ChatGPT's (shown under the status, small). */
  notice?: string
  /** The brain asked for real work: send `text` to the chat for `dept`. */
  onHandoff: (dept: string, text: string) => void
  /** The finished lines so far, each time they change, and once more at the end. */
  onLines: (lines: ConverseLine[]) => void
  /** The overlay closed (end, Esc, or the session ended). */
  onClose: () => void
}

export function Converse({ lang, dept, repo, sub, block, chat, notice, onHandoff, onLines, onClose }: ConverseProps) {
  const isAr = lang === "ar"
  const [available, setAvailable] = useState(false)
  const [s, dispatch] = useReducer(reduce, initialState)
  const [muted, setMuted] = useState(false)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  /** The first conversation on a computer downloads the speech model: how far it is. */
  const [fetching, setFetching] = useState<ModelFetch | null>(null)
  /** A note from the voice engine (a better voice can be installed), shown with the page's own `notice`. */
  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  /** A reply finished with no audio (no voice on this system): only then is its text shown. */
  const [unvoiced, setUnvoiced] = useState<string | null>(null)
  const voiced = useRef(new Set<number>())
  const session = useRef<number | null>(null)
  const speaker = useRef<Speaker | null>(null)
  const mic = useRef<Mic | null>(null)
  const micLevel = useRef(0)
  // Kun's level when Rust has the sound (no `speaker`, no `mic` here); null when silent.
  const outLevel = useRef<number | null>(null)
  const linesRef = useRef<ConverseLine[]>([])
  const closed = useRef(false)
  const live = useRef({ onHandoff, onLines, onClose, chat })
  live.current = { onHandoff, onLines, onClose, chat }
  /** What the chat looked like when it was last handed to Rust (`chatSignature`). */
  const sent = useRef<string | null>(null)
  micLevel.current = s.level
  linesRef.current = s.lines

  useEffect(() => setAvailable(isTauri()), [])

  const finish = useCallback(() => {
    if (closed.current) return
    closed.current = true
    const id = session.current
    session.current = null
    speaker.current?.close()
    speaker.current = null
    void mic.current?.stop().catch(() => {})
    mic.current = null
    if (id !== null) void converseStop(id).catch(() => {})
    live.current.onLines(finalLines(linesRef.current))
    live.current.onClose()
  }, [])

  useEffect(() => {
    if (!available) return
    let dead = false
    const onEvent = (e: ConverseEvent) => {
      if (dead || (session.current !== null && e.session !== session.current)) return
      dispatch(e)
      const sp = speaker.current
      switch (e.kind) {
        case "reply_audio":
          voiced.current.add(e.turn)
          setUnvoiced(null)
          sp?.push(e.turn, e.seq, e.sample_rate, e.pcm)
          break
        case "reply_done": {
          sp?.done(e.turn)
          const said = linesRef.current.find((l) => l.who === "kun" && l.turn === e.turn)?.text
          setUnvoiced(!voiced.current.has(e.turn) && said ? said : null)
          break
        }
        case "barge_in":
          sp?.stop() // the reply is dropped on this machine too, at once
          break
        case "output":
          setPlaying(e.playing)
          outLevel.current = e.playing ? e.level : null
          break
        case "handed_off":
          live.current.onHandoff(e.dept, e.text)
          break
        case "notice":
          setVoiceNote(e.text)
          break
        case "closed":
          finish()
          break
      }
    }
    ;(async () => {
      try {
        // No speech model yet (a new computer): download it here, with progress, then start.
        const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
        await ensureModel({ status: voiceStatus, download: downloadModel, wait, alive: () => !dead }, setFetching)
        if (dead) return
        const now = live.current.chat?.()
        sent.current = live.current.chat ? chatSignature(now ?? null) : null
        const screenName = screenOf(window.location.pathname)
        const privateChat = live.current.chat ? now === null : false
        const id = await converseStart({ lang: isAr ? "ar" : "en", dept, repo, sub, block, screen: screenName, chat: now ?? null, privateChat }, onEvent)
        if (dead) return void converseStop(id).catch(() => {})
        session.current = id
        const native = await converseSound(id)
        if (dead) return // `finish` stopped the session, and its devices with it
        if (!native) speaker.current = createSpeaker(id, setPlaying)
        if (!native) try {
          const m = await startMic(
            id,
            (err) => setFault(String(err)),
            (f: MicFault | null) => {
              const say = (x: MicFault): string => micFaultText(x, micOsOf(navigator.userAgent), isAr ? "ar" : "en")
              // Recovered: take down only the sentence the mic raised, never another fault that came since.
              if (f) setFault(say(f))
              else setFault((cur) => (cur === say("no_sound") || cur === say("missing") ? null : cur))
            },
          )
          if (dead) return void m.stop().catch(() => {})
          mic.current = m
        } catch (err) {
          const name = errorNameOf(err)
          setFault(micFaultText(micFaultOf(name), micOsOf(navigator.userAgent), isAr ? "ar" : "en", name))
        }
        dispatch(START)
        setReady(true)
      } catch (err) {
        if (!dead) setFault(String(err))
      }
    })()
    return () => {
      dead = true
      finish()
    }
    // The session belongs to the mount; language, dept and repo are read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available])

  // Each finished line reaches the chat as it is said (a reply once it is whole, or cut to what was heard).
  useEffect(() => {
    if (!closed.current) live.current.onLines(s.lines.filter((l) => l.final))
  }, [s.lines])

  // While the conversation is open the chat on screen is handed to Rust again, when it changed. A failed push is ignored: the next tick tries again.
  useEffect(() => {
    if (!available || !ready || !live.current.chat) return
    const tick = setInterval(() => {
      const id = session.current
      const now = live.current.chat?.()
      if (id === null || now === undefined) return
      const sig = chatSignature(now)
      if (sig === sent.current) return
      void converseChat(id, now ?? [], now === null)
        .then(() => {
          sent.current = sig
        })
        .catch(() => {})
    }, 3000)
    return () => clearInterval(tick)
  }, [available, ready])

  useEffect(() => {
    if (!available) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopPropagation()
      finish()
    }
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [available, finish])

  // The orb's level is read every frame, never through React.
  const level = useCallback(() => outLevel.current ?? (speaker.current?.playing() ? speaker.current.level() : micLevel.current), [])

  if (!available) return null

  const l = isAr ? "ar" : "en"
  const mode: OrbMode = !ready ? "idle" : playing ? "speaking" : s.phase === "thinking" ? "thinking" : s.phase === "listening" || s.phase === "speaking" ? "listening" : "idle"
  const interruptible = playing
  const deadMic = s.silent && !playing
  const status = fault ?? s.error ?? (!ready ? (fetching ? fetchLabel(fetching, t.fetching[l]) : t.starting[l]) : deadMic ? t.silent[l] : playing ? t.speaking[l] : s.phase === "thinking" ? t.thinking[l] : t.listening[l])

  const interrupt = () => {
    speaker.current?.stop()
    if (session.current !== null) void converseInterrupt(session.current).catch(() => {})
  }
  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    mic.current?.setMuted(next)
    if (session.current !== null) void converseMute(session.current, next).catch(() => {})
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={isAr ? "rtl" : "ltr"}
      className="fixed inset-0 z-[200] flex flex-col items-center justify-between gap-6 bg-background px-6 pb-10 pt-16 text-foreground"
    >
      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-8">
        <Orb mode={mode} level={level} onClick={interruptible ? interrupt : undefined} label={interruptible ? t.interrupt[l] : undefined} />
        <p
          role={fault || s.error ? "alert" : "status"}
          dir="auto"
          className={cn("min-h-5 max-w-md text-balance text-center text-sm", fault || s.error || deadMic ? "text-destructive" : "text-muted-foreground")}
        >
          {status}
        </p>
        {(notice || voiceNote) && (
          <p dir="auto" className="max-w-md text-balance text-center text-xs text-muted-foreground/80">
            {[notice, voiceNote].filter(Boolean).join(" ")}
          </p>
        )}
        {/* Voice only: the words are not shown here (they go to the chat). A reply with no audio is the exception. */}
        {unvoiced && (
          <p dir="auto" className="w-full max-w-xl text-balance text-center text-[15px] leading-6 text-foreground">
            {unvoiced}
          </p>
        )}
      </div>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={muted}
          aria-label={muted ? t.unmute[l] : t.mute[l]}
          title={muted ? t.unmute[l] : t.mute[l]}
          className={cn(
            "flex size-14 items-center justify-center rounded-full transition-colors",
            muted ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/70",
          )}
        >
          {muted ? <MicOffIcon className="size-6" aria-hidden /> : <MicIcon className="size-6" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={finish}
          aria-label={t.end[l]}
          title={t.end[l]}
          className="flex size-14 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-muted/70"
        >
          <XIcon className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  )
}

export default Converse
