"use client"

// meeting — the room's two transcript hooks: who says it is transcribing (everyone hears), and this person's own transcript.
import { useCallback, useEffect, useRef, useState } from "react"
import type { Room } from "livekit-client"

import { copy, type Text } from "./config"
import { transcriptMaySave } from "./transcript-actions"
import { TranscribeSession, type SaveOutcome } from "./transcript-session"
import { TOPIC, applyAnnounce, dropAnnouncer, inTime, parseAnnounce, type Announcers } from "./transcript-pure"
import type { Line, StopWhy } from "./types"

/** The others in the room who say they are transcribing. */
export function useAnnouncers(room: Room | null): Announcers {
  const [who, setWho] = useState<Announcers>(new Map())
  useEffect(() => {
    if (!room) return
    const onData = (payload: Uint8Array, participant?: { identity: string }, _kind?: unknown, topic?: string) => {
      if (topic === TOPIC) setWho((s) => applyAnnounce(s, participant?.identity, parseAnnounce(payload)))
    }
    const onLeft = (p: { identity: string }) => setWho((s) => dropAnnouncer(s, p.identity))
    const on = room.on.bind(room) as unknown as (e: string, f: (...a: never[]) => void) => void
    const off = room.off.bind(room) as unknown as (e: string, f: (...a: never[]) => void) => void
    on("dataReceived", onData)
    on("participantDisconnected", onLeft)
    return () => {
      off("dataReceived", onData)
      off("participantDisconnected", onLeft)
    }
  }, [room])
  return who
}

export type Phase = "off" | "starting" | "on" | "saving"

const same = (s: string): Text => ({ en: s, ar: s })

/** The words for how a save went; null when there is nothing to say. */
function outcomeNotice(o: SaveOutcome): Text | null {
  if (o.kind === "saved") return o.kept < o.total ? { en: `Saved ${o.kept} of ${o.total} lines: the note is full.`, ar: `حُفظ ${o.kept} من ${o.total} سطراً: الملاحظة ممتلئة.` } : copy.transcriptSaved
  if (o.kind === "private") return copy.transcriptPrivate
  if (o.kind === "failed") return o.message ? same(o.message) : copy.transcriptFailed
  return null
}

const minutesNotice = (m: "writing" | "added" | "none"): Text => (m === "writing" ? copy.minutesWriting : m === "added" ? copy.minutesAdded : copy.transcriptSaved)
const savedNotices: Text[] = [copy.transcriptSaved, copy.minutesWriting]

const limitNotice = (why: StopWhy): Text => (why === "time" ? copy.limitTime : copy.limitSize)

/** This person's transcript. `stop` and `silence` are stable and work after the page has gone: the save does not need the router. */
export function useTranscribe(room: Room | null, o: { uid: string; title: string; lang: string }) {
  const [phase, setPhase] = useState<Phase>("off")
  const [lines, setLines] = useState<Line[]>([])
  const [notice, setNotice] = useState<Text | null>(null)
  const [mayNote, setMayNote] = useState<boolean | null>(null)
  const session = useRef<TranscribeSession | null>(null)
  const limit = useRef<StopWhy | null>(null)
  const minutes = useRef<"writing" | "added" | "none">("none")
  const latest = useRef(o)
  latest.current = o
  // The page went (or was asked to stop) while the transcript was still starting: it stops as soon as it has started.
  const gone = useRef(false)

  const stop = useCallback(async (): Promise<SaveOutcome | null> => {
    const s = session.current
    if (!s) {
      gone.current = true
      return null
    }
    setPhase("saving")
    const out = await s.stop()
    session.current = null
    // A save that went wrong is what the person must hear; else the limit that ended it, else how the save went.
    const bad = out.kind === "failed" || out.kind === "private" || (out.kind === "saved" && out.kept < out.total)
    setNotice(bad ? outcomeNotice(out) : limit.current ? limitNotice(limit.current) : out.kind === "saved" ? minutesNotice(minutes.current) : outcomeNotice(out))
    limit.current = null
    setPhase("off")
    return out
  }, [])

  const start = useCallback(() => {
    if (!room || session.current || phase !== "off") return
    setPhase("starting")
    setLines([])
    setNotice(null)
    limit.current = null
    minutes.current = "none"
    gone.current = false
    const { uid, title, lang } = latest.current
    TranscribeSession.begin(room, {
      uid,
      title,
      lang,
      hooks: {
        onLine: (l) => setLines((a) => inTime(a, l)),
        onLimit: (why) => {
          limit.current = why
          void stop()
        },
        onSkipped: () => setNotice(copy.tooMany),
        onError: () => undefined,
        // Only the plain "saved" gives way to this: a note that is full or a limit is what the person must read.
        onMinutes: (m) => {
          minutes.current = m
          setNotice((n) => (n && savedNotices.includes(n) ? minutesNotice(m) : n))
        },
      },
    }).then(
      (s) => {
        session.current = s
        if (gone.current) {
          void stop()
          return
        }
        setPhase("on")
        transcriptMaySave().then(setMayNote, () => setMayNote(false))
      },
      (e: unknown) => {
        setNotice(same(typeof e === "string" ? e : e instanceof Error ? e.message : copy.failed.en))
        setPhase("off")
      },
    )
  }, [room, phase, stop])

  const silence = useCallback(async () => {
    await session.current?.silence()
  }, [])

  // Leaving the page by any road (a sidebar link, a dropped call) ends the transcript and saves it.
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      void session.current?.stop()
    }
  }, [])

  const dismiss = useCallback(() => {
    setNotice(null)
    setLines([])
  }, [])

  return { phase, lines, notice, mayNote, start, stop, silence, dismiss }
}
