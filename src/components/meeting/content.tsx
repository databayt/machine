"use client"

// `/meeting/?uid=<event uid>&t=<title>` — one video room, bare: tiles and five icon buttons, nothing else.
// The ticket comes from kun through rust (`join`); the media goes from this webview to LiveKit. The
// library is loaded only here, in the browser (`import("livekit-client")`), never at build time.
// Leaving (or being dropped) makes a note tied to the event and opens it.
import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { MicIcon, MicOffIcon, MonitorUpIcon, PhoneOffIcon, VideoIcon, VideoOffIcon } from "lucide-react"
import type { Participant, Room } from "livekit-client"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { notesCreate, notesLinked, notesSync } from "../notes/actions"
import { notesHref } from "../notes/pure"
import { OpenInMachine, useInMachine } from "../shell/content"
import { OfficeCrumbs } from "../office/crumbs"
import { PageShell } from "../shell/page"
import { meetJoin } from "./actions"
import { CopyGuestLink } from "./copylink"
import { copy } from "./config"
import { MeetingSkeleton } from "./loading"
import { gridCols, initialOf, joinErrorText, noteTitleFor } from "./pure"

type Phase = "checking" | "unsupported" | "joining" | "live" | "error"

interface TileSpec {
  key: string
  participant: Participant
  screen: boolean
}

const COLS = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
} as const

/** The source of a track, compared as text (the library's enum is only loaded in the browser). */
const sourceOf = (p: { source: unknown }): string => String(p.source)

export default function Meeting({ lang }: { lang: Locale }): React.JSX.Element | null {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const params = useSearchParams()
  const router = useRouter()
  const uid = params.get("uid") ?? ""
  const title = params.get("t") ?? ""

  const [phase, setPhase] = useState<Phase>("checking")
  const [error, setError] = useState<unknown>(null)
  const [room, setRoom] = useState<Room | null>(null)
  const [guestUrl, setGuestUrl] = useState<string | null>(null)
  // Bumped on every room event that changes who is shown or what they send.
  const [, setTick] = useState(0)
  const ending = useRef(false)

  const finish = useCallback(async () => {
    if (ending.current) return
    ending.current = true
    try {
      // Everyone in the call lands on the same note: take the event's note if a teammate already
      // made it (after a sync pulls it in), and make one only when there is none.
      await notesSync().catch(() => undefined)
      const [have] = await notesLinked({ mail: null, event: uid }).catch(() => [])
      const n = have ?? (await notesCreate({ title: noteTitleFor(title, lang), mail: null, event: uid }))
      router.push(notesHref(lang, n.path))
    } catch {
      router.push(notesHref(lang))
    }
  }, [lang, router, title, uid])

  useEffect(() => {
    if (!inApp) return
    if (typeof RTCPeerConnection === "undefined" || typeof navigator === "undefined" || !navigator.mediaDevices) {
      setPhase("unsupported")
      return
    }
    if (!uid) {
      setError("")
      setPhase("error")
      return
    }
    let cancelled = false
    let current: Room | null = null
    setPhase("joining")
    ;(async () => {
      try {
        const ticket = await meetJoin(uid)
        if (!cancelled) setGuestUrl(ticket.guestUrl ?? null)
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
        // A computer without a camera (or a refused permission) still joins with its microphone.
        await r.localParticipant.setMicrophoneEnabled(true).catch(() => undefined)
        await r.localParticipant.setCameraEnabled(true).catch(() => undefined)
        bump()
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
  }, [inApp, uid])

  if (inApp === null)
    return (
      <PageShell crumbs={<OfficeCrumbs lang={lang} />} title={t(copy.title)} className="max-w-none pb-24">
        <MeetingSkeleton />
      </PageShell>
    )
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  if (phase !== "live" || !room) {
    const line =
      phase === "unsupported"
        ? t(copy.unsupported)
        : phase === "error"
          ? t(error === "" ? copy.failed : joinErrorText(error))
          : t(copy.joining)
    return (
      <PageShell title={t(copy.title)} crumbs={<OfficeCrumbs lang={lang} />}>
        <p role={phase === "error" || phase === "unsupported" ? "alert" : "status"} className="text-muted-foreground text-sm" dir="auto">
          {line}
        </p>
      </PageShell>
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

  return (
    <PageShell crumbs={<OfficeCrumbs lang={lang} />} title={t(copy.title)} className="max-w-none pb-24">
      <div className={cn("grid gap-2", COLS[gridCols(specs.length)])}>
        {specs.map((s) => (
          <Tile key={s.key} spec={s} you={t(copy.you)} isLocal={s.participant === local} />
        ))}
      </div>
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center">
        <div className="bg-background/90 pointer-events-auto flex items-center gap-2 rounded-full p-2 shadow-lg backdrop-blur">
          <Control label={t(copy.mic)} on={mic} onClick={toggle((v) => local.setMicrophoneEnabled(v), mic)}>
            {mic ? <MicIcon /> : <MicOffIcon />}
          </Control>
          <Control label={t(copy.camera)} on={cam} onClick={toggle((v) => local.setCameraEnabled(v), cam)}>
            {cam ? <VideoIcon /> : <VideoOffIcon />}
          </Control>
          <Control label={t(copy.share)} on={sharing} onClick={toggle((v) => local.setScreenShareEnabled(v), sharing)} accent>
            <MonitorUpIcon />
          </Control>
          {guestUrl && <CopyGuestLink url={guestUrl} isAr={lang === "ar"} size="icon-lg" className="rounded-full" />}
          <Button
            size="icon-lg"
            className="rounded-full bg-red-600 text-white hover:bg-red-600/90"
            aria-label={t(copy.leave)}
            title={t(copy.leave)}
            onClick={() => void room.disconnect()}
          >
            <PhoneOffIcon strokeWidth={1.75} />
          </Button>
        </div>
      </div>
    </PageShell>
  )
}

function Control({ label, on, accent = false, onClick, children }: { label: string; on: boolean; accent?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      size="icon-lg"
      variant={accent ? (on ? "default" : "secondary") : on ? "secondary" : "default"}
      className="rounded-full [&_svg]:stroke-[1.75]"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/** One tile: the person's camera (or their screen), their name over it; a letter when there is no video. Remote audio plays from here. */
function Tile({ spec, you, isLocal }: { spec: TileSpec; you: string; isLocal: boolean }) {
  const { participant: p, screen } = spec
  const video = useRef<HTMLVideoElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const pubs = [...p.trackPublications.values()]
  const want = screen ? "screen_share" : "camera"
  const shown = pubs.find((x) => sourceOf(x) === want && x.track && !x.isMuted)
  // What is attached is decided by these ids, so a mute elsewhere does not re-attach everything.
  const videoKey = shown?.trackSid ?? ""
  const audioKey = isLocal || screen ? "" : pubs.filter((x) => String(x.track?.kind) === "audio" && x.track).map((x) => x.trackSid).join()
  const name = (p.name || p.identity || "").trim()

  useEffect(() => {
    const el = video.current
    const track = shown?.track
    if (!el || !track) return
    track.attach(el)
    return () => {
      track.detach(el)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoKey])

  useEffect(() => {
    const div = host.current
    if (!div || !audioKey) return
    const attached = pubs.flatMap((x) => (String(x.track?.kind) === "audio" && x.track ? [x.track] : []))
    for (const track of attached) div.appendChild(track.attach())
    return () => {
      for (const track of attached) for (const el of track.detach()) el.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioKey])

  return (
    <div className="bg-muted relative aspect-video overflow-hidden rounded-2xl">
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        className={cn("absolute inset-0 size-full", screen ? "object-contain" : "object-cover", isLocal && !screen && "-scale-x-100", !shown && "hidden")}
      />
      {!shown && (
        <span aria-hidden className="text-muted-foreground absolute inset-0 flex items-center justify-center text-4xl font-medium">
          {initialOf(name)}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/50 to-transparent px-3 pt-6 pb-2 text-xs text-white" dir="auto">
        {isLocal ? you : name}
      </span>
      <div ref={host} hidden />
    </div>
  )
}
