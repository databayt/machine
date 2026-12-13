"use client"

// voice — live voice on the ChatGPT seat (machine#192): the same bare screen as Converse (orb, one status line, mute,
// end), but the voice loop is ChatGPT's own, running in the hidden seat after a company-brain briefing. No transcript
// on screen; the turns are handed to onClose for the archive. Any failure hands over to the Kun voice (onFallback).
import { useCallback, useEffect, useRef, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { useRouter } from "next/navigation"
import { MicIcon, MicOffIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { seatVoiceEnd, seatVoiceMute, seatVoiceProgress, seatVoiceStart, seatVoiceState } from "../brainstorm/actions"
import type { ConverseLine } from "./converse-pure"
import { Orb, type OrbMode } from "./orb"

const t = {
  briefing: { en: "Briefing ChatGPT with the company…", ar: "أُطلع ChatGPT على الشركة…" },
  connecting: { en: "Connecting the voice…", ar: "أوصل الصوت…" },
  talk: { en: "Talk", ar: "تحدث" },
  speaking: { en: "Speaking", ar: "يتحدث" },
  ending: { en: "Saving the conversation…", ar: "أحفظ المحادثة…" },
  mute: { en: "Mute microphone", ar: "كتم الميكروفون" },
  unmute: { en: "Unmute microphone", ar: "إلغاء كتم الميكروفون" },
  end: { en: "End", ar: "إنهاء" },
  signIn: { en: "ChatGPT needs you to sign in, once. It stays signed in after that.", ar: "يحتاج ChatGPT أن تسجّل الدخول مرة واحدة، ويبقى الدخول محفوظاً بعدها." },
  signInGo: { en: "Sign in to ChatGPT", ar: "سجّل الدخول في ChatGPT" },
  kunVoice: { en: "Use Kun voice", ar: "استخدم صوت كن" },
}

/** ChatGPT is signed out (Rust's `login: …` / "signed you out"): the person signs in, not a silent fallback (machine#198). */
const isSignedOut = (why: string) => /\blogin:|signed you out/i.test(why)

/** How long the call may take to come up after the voice button is pressed. */
const CONNECT_MS = 12_000
const POLL_MS = 100
/** The whole start (pacing, page, brief, ChatGPT's "Ready") may take this long before the Kun voice takes over. */
const START_MS = 120_000

export interface SeatConverseProps {
  lang: Locale
  dept?: string
  repo?: string
  /** The chat holds client data: Rust refuses the start. */
  privateChat?: boolean
  /** The call ended: the spoken turns, for the archive. */
  onClose: (lines: ConverseLine[]) => void
  /** ChatGPT voice could not run (signed out, limit, no button…): the Kun voice takes over. */
  onFallback: (reason: string) => void
}

export function SeatConverse({ lang, dept, repo, privateChat, onClose, onFallback }: SeatConverseProps) {
  const l = lang === "ar" ? "ar" : "en"
  // Gate like Converse: the call starts once `available` flips, so a dev double-mount never starts two calls.
  const [available, setAvailable] = useState(false)
  useEffect(() => setAvailable(isTauri()), [])
  const router = useRouter()
  const [phase, setPhase] = useState<"briefing" | "connecting" | "live" | "ending" | "signin">("briefing")
  const [signedOut, setSignedOut] = useState("")
  const [muted, setMuted] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [progress, setProgress] = useState("")
  const level = useRef(0)
  const done = useRef(false)
  const live = useRef({ onClose, onFallback })
  live.current = { onClose, onFallback }

  const fail = useCallback((why: string) => {
    if (done.current) return
    done.current = true
    void seatVoiceEnd().catch(() => [])
    // Signed out: the page used to flash and vanish. Now the call stops here and offers the sign-in page.
    if (isSignedOut(why)) {
      setSignedOut(why)
      setPhase("signin")
      return
    }
    live.current.onFallback(why)
  }, [])

  const goSignIn = () => {
    live.current.onClose([])
    router.push(`/${l}/brainstorm/?item=chatgpt`)
  }

  const finish = useCallback(async () => {
    if (done.current) return
    done.current = true
    setPhase("ending")
    const turns = await seatVoiceEnd().catch(() => [])
    live.current.onClose(turns.map((x) => ({ who: x.role === "user" ? "you" : "kun", text: x.text, final: true })))
  }, [])

  useEffect(() => {
    if (!available) return
    done.current = false
    let dead = false
    let timer: ReturnType<typeof setInterval> | undefined
    ;(async () => {
      const ticker = setInterval(() => void seatVoiceProgress().then((p) => !dead && setProgress(p), () => {}), 500)
      try {
        await Promise.race([
          seatVoiceStart({ dept, repo, lang: l, privateChat }),
          new Promise((_, reject) => setTimeout(() => reject(new Error("ChatGPT took too long to start")), START_MS)),
        ])
      } catch (e) {
        clearInterval(ticker)
        if (!dead) fail(String(e))
        return
      }
      clearInterval(ticker)
      if (dead) return
      setPhase("connecting")
      const pressed = Date.now()
      let up = false
      timer = setInterval(async () => {
        const s = await seatVoiceState().catch(() => null)
        if (dead || !s) return
        if (s.limit) return fail(s.limit)
        level.current = s.level
        setSpeaking(s.level > 0.04)
        if (s.active && !up) {
          up = true
          setPhase("live")
        } else if (!s.active && up) {
          void finish() // the page ended the call itself
        } else if (!s.active && Date.now() - pressed > CONNECT_MS) {
          fail("ChatGPT's voice did not connect")
        }
      }, POLL_MS)
    })()
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopPropagation()
      void finish()
    }
    window.addEventListener("keydown", key, true)
    return () => {
      dead = true
      if (timer) clearInterval(timer)
      window.removeEventListener("keydown", key, true)
      if (!done.current) {
        done.current = true
        void seatVoiceEnd().catch(() => [])
      }
    }
    // The call belongs to the mount: language, dept and repo are read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available])

  const readLevel = useCallback(() => level.current, [])
  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    void seatVoiceMute(next).catch(() => {})
  }

  const mode: OrbMode = phase === "live" ? (speaking ? "speaking" : "listening") : phase === "ending" || phase === "signin" ? "idle" : "thinking"
  const status = phase === "signin" ? t.signIn[l] : phase === "briefing" ? progress || t.briefing[l] : phase === "connecting" ? t.connecting[l] : phase === "ending" ? t.ending[l] : speaking ? t.speaking[l] : t.talk[l]

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={l === "ar" ? "rtl" : "ltr"}
      className="fixed inset-0 z-[200] flex flex-col items-center justify-between gap-6 bg-background px-6 pb-10 pt-16 text-foreground"
    >
      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-8">
        <Orb mode={mode} level={readLevel} />
        <p role="status" dir="auto" className="min-h-5 max-w-md text-balance text-center text-sm text-muted-foreground">
          {status}
        </p>
      </div>
      {phase === "signin" ? (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={goSignIn}
            className="h-11 rounded-full bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            {t.signInGo[l]}
          </button>
          <button
            type="button"
            onClick={() => live.current.onFallback(signedOut)}
            className="h-11 rounded-full bg-muted px-6 text-sm text-foreground transition-colors hover:bg-muted/70"
          >
            {t.kunVoice[l]}
          </button>
          <button
            type="button"
            onClick={() => live.current.onClose([])}
            aria-label={t.end[l]}
            title={t.end[l]}
            className="flex size-11 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-muted/70"
          >
            <XIcon className="size-5" aria-hidden />
          </button>
        </div>
      ) : (
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={toggleMute}
          disabled={phase !== "live"}
          aria-pressed={muted}
          aria-label={muted ? t.unmute[l] : t.mute[l]}
          title={muted ? t.unmute[l] : t.mute[l]}
          className={cn(
            "flex size-14 items-center justify-center rounded-full transition-colors disabled:opacity-40",
            muted ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/70",
          )}
        >
          {muted ? <MicOffIcon className="size-6" aria-hidden /> : <MicIcon className="size-6" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => void finish()}
          aria-label={t.end[l]}
          title={t.end[l]}
          className="flex size-14 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-muted/70"
        >
          <XIcon className="size-6" aria-hidden />
        </button>
      </div>
      )}
    </div>
  )
}

export default SeatConverse
