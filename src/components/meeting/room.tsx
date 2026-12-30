"use client"

// The video room of `/meeting/?uid=<event uid>&t=<title>`: a dark stage, tiles, and a floating bar of five round buttons.
// The ticket comes from kun through rust (`join`); the media goes from this webview to LiveKit. The library is loaded
// only here, in the browser (`import("livekit-client")`), never at build time. A person joins with camera and microphone off
// and turns them on from the bar. Leaving (or being dropped) makes a note tied to the event and opens it.
import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { CaptionsIcon, MicIcon, MicOffIcon, MonitorUpIcon, PhoneOffIcon, UserPlusIcon, VideoIcon, VideoOffIcon } from "lucide-react"
import type { Room } from "livekit-client"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { useHoldUpdate } from "../health/place"
import { notesHref } from "../notes/pure"
import { meetJoin } from "./actions"
import { copy } from "./config"
import { InviteDialog } from "./invite"
import { eventNote } from "./note"
import { gridCols, joinErrorText, withUid } from "./pure"
import { SoundButton } from "./sound"
import { Control, sourceOf, Tile, type TileSpec } from "./tiles"
import { TranscribingBanner, TranscriptPanel } from "./transcript-panel"
import { useAnnouncers, useTranscribe } from "./use-transcribe"

type Phase = "checking" | "unsupported" | "joining" | "live" | "error"

const COLS = {
  1: "grid-cols-1 max-w-4xl",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
} as const

export function MeetingRoom({ lang, uid, title, fresh = false }: { lang: Locale; uid: string; title: string; fresh?: boolean }) {
  const t = tr(lang === "ar")
  const router = useRouter()

  const [phase, setPhase] = useState<Phase>("checking")
  const [error, setError] = useState<unknown>(null)
  const [room, setRoom] = useState<Room | null>(null)
  const [guestUrl, setGuestUrl] = useState<string | null>(null)
  // A meeting just made has nobody in it: the invitation opens by itself.
  const [inviting, setInviting] = useState(fresh)
  // Bumped on every room event that changes who is shown or what they send.
  const [, setTick] = useState(0)
  const ending = useRef(false)
  const tx = useTranscribe(room, { uid, title, lang })
  const others = useAnnouncers(room)
  useHoldUpdate(phase === "joining" || phase === "live")

  const finish = useCallback(async () => {
    if (ending.current) return
    ending.current = true
    try {
      // A transcript is saved into the note before the page moves on (the same note, found below).
      await tx.stop()
      // Everyone in the call lands on the same note: the event's note, made now only when there is none.
      const n = await eventNote(uid, title, lang)
      router.push(notesHref(lang, n.path))
    } catch {
      router.push(notesHref(lang))
    }
  }, [lang, router, title, tx.stop, uid])

  useEffect(() => {
    if (typeof RTCPeerConnection === "undefined" || typeof navigator === "undefined" || !navigator.mediaDevices) {
      setPhase("unsupported")
      return
    }
    let cancelled = false
    let current: Room | null = null
    setPhase("joining")
    ;(async () => {
      try {
        const ticket = await meetJoin(uid)
        if (!cancelled) setGuestUrl(ticket.guestUrl ? withUid(ticket.guestUrl, uid) : null)
        const lk = await import("livekit-client")
        if (cancelled) return
        const r = new lk.Room({ adaptiveStream: true, dynacast: true })
        current = r
        const bump = () => setTick((n) => n + 1)
        // The same plain callback for nine events: typed loosely here, the library's per-event types add nothing.
        const listen = r.on.bind(r) as unknown as (event: string, f: () => void) => void
        for (const e of [
          lk.RoomEvent.ParticipantConnected,
          lk.RoomEvent.ParticipantDisconnected,
          lk.RoomEvent.TrackSubscribed,
          lk.RoomEvent.TrackUnsubscribed,
          lk.RoomEvent.TrackMuted,
          lk.RoomEvent.TrackUnmuted,
          lk.RoomEvent.LocalTrackPublished,
          lk.RoomEvent.LocalTrackUnpublished,
          lk.RoomEvent.ParticipantNameChanged,
        ] as const)
          listen(e, bump)
        r.on(lk.RoomEvent.Disconnected, () => {
          if (!cancelled) void finish()
        })
        await r.connect(ticket.url, ticket.token)
        if (cancelled) {
          void r.disconnect()
          return
        }
        setRoom(r)
        setPhase("live")
      } catch (e) {
        if (cancelled) return
        setError(e)
        setPhase("error")
      }
    })()
    return () => {
      cancelled = true
      void current?.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  const stage = "relative m-3 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-neutral-950"

  if (phase !== "live" || !room) {
    const line =
      phase === "unsupported"
        ? t(copy.unsupported)
        : phase === "error"
          ? t(error === "" ? copy.failed : joinErrorText(error))
          : t(copy.joining)
    return (
      <div className={cn(stage, "items-center justify-center p-6")}>
        <p role={phase === "error" || phase === "unsupported" ? "alert" : "status"} className="text-sm text-neutral-300" dir="auto">
          {line}
        </p>
      </div>
    )
  }

  const local = room.localParticipant
  const specs: TileSpec[] = []
  for (const p of [local, ...room.remoteParticipants.values()]) {
    specs.push({ key: p.identity, participant: p, screen: false })
    if ([...p.trackPublications.values()].some((x) => sourceOf(x) === "screen_share" && x.track))
      specs.push({ key: `${p.identity}:screen`, participant: p, screen: true })
  }

  const toggle = (run: (on: boolean) => Promise<unknown>, on: boolean) => () => void run(!on).catch(() => undefined).finally(() => setTick((n) => n + 1))
  const mic = local.isMicrophoneEnabled
  const cam = local.isCameraEnabled
  const sharing = local.isScreenShareEnabled
  const transcribing = tx.phase === "on" || tx.phase === "starting"
  const blocked = (!transcribing && others.size > 0) || tx.phase === "starting" || tx.phase === "saving"
  // The "off" message goes out before the room is left, then the transcript saves while the call ends.
  const leave = async () => {
    await tx.silence()
    void tx.stop()
    await room.disconnect()
  }

  return (
    <div className={stage}>
      {(others.size > 0 || tx.phase === "on") && <TranscribingBanner text={t(copy.transcribing)} names={[...others.values()]} />}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-3 pb-24">
        <div className={cn("grid w-full gap-3", COLS[gridCols(specs.length)])}>
          {specs.map((s) => (
            <Tile key={s.key} spec={s} you={t(copy.you)} isLocal={s.participant === local} />
          ))}
        </div>
      </div>
      {(tx.phase !== "off" || tx.notice !== null) && <TranscriptPanel lines={tx.lines} phase={tx.phase} notice={tx.notice} mayNote={tx.mayNote} t={t} onClose={tx.dismiss} />}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-neutral-800/90 p-2 shadow-lg backdrop-blur">
          <Control label={t(copy.mic)} on={mic} onClick={toggle((v) => local.setMicrophoneEnabled(v), mic)}>
            {mic ? <MicIcon /> : <MicOffIcon />}
          </Control>
          <Control label={t(copy.camera)} on={cam} onClick={toggle((v) => local.setCameraEnabled(v), cam)}>
            {cam ? <VideoIcon /> : <VideoOffIcon />}
          </Control>
          <Control label={t(copy.share)} on={sharing} onClick={toggle((v) => local.setScreenShareEnabled(v), sharing)} accent>
            <MonitorUpIcon />
          </Control>
          <Control label={t(transcribing ? copy.transcribeStop : others.size > 0 ? copy.transcribeBusy : copy.transcribe)} on={transcribing} accent disabled={blocked} onClick={() => (transcribing ? void tx.stop() : tx.start())}>
            <CaptionsIcon />
          </Control>
          {guestUrl && (
            <Control label={t(copy.invite)} on={inviting} accent onClick={() => setInviting(true)}>
              <UserPlusIcon />
            </Control>
          )}
          <Button size="icon-lg" className="size-11 rounded-full bg-red-600 text-white hover:bg-red-600/90" aria-label={t(copy.leave)} title={t(copy.leave)} onClick={() => void leave()}>
            <PhoneOffIcon strokeWidth={1.75} />
          </Button>
        </div>
      </div>
      <SoundButton room={room} label={t(copy.soundOn)} />
      {guestUrl && <InviteDialog lang={lang} url={guestUrl} title={title} open={inviting} onOpenChange={setInviting} />}
    </div>
  )
}
