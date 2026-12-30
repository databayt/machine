// meeting — one transcript of the room this person is in, on this computer: it listens to every voice (their own microphone
// and each remote track), says to the room that it is doing so, and at the end saves the lines into the meeting's note.
// Not React: the page holds one of these and the room's buttons call it.
import type { Room } from "livekit-client"

import { editNote } from "../notes/open"
import { eventNote } from "./note"
import { setWriting } from "./note-work"
import { transcriptAppend, transcriptEndTrack, transcriptFeed, transcriptMaySave, transcriptPlace, transcriptStart, transcriptStop, transcriptSummary } from "./transcript-actions"
import { ANNOUNCE_EVERY_MS, TOPIC, announceBytes, diffTaps, speakerName } from "./transcript-pure"
import { Taps } from "./transcript-tap"
import type { Line, StopWhy } from "./types"

/** The room events after which who is heard may have changed. */
const CHANGES = ["trackSubscribed", "trackUnsubscribed", "trackMuted", "trackUnmuted", "localTrackPublished", "localTrackUnpublished", "participantConnected", "participantDisconnected", "participantNameChanged"]

/** Audio chunks waiting to go to rust for one person; past this the newest are dropped (rust is behind). */
const MAX_BACKLOG = 40

export interface Hooks {
  onLine: (line: Line) => void
  /** The limit was reached: stop and save. */
  onLimit: (why: StopWhy) => void
  onSkipped: (name: string) => void
  onError: (msg: string) => void
  /** The transcript is in the note and Claude writes the minutes; then whether they were added. */
  onMinutes: (state: "writing" | "added" | "none") => void
}

export interface Options {
  uid: string
  title: string
  lang: string
  hooks: Hooks
}

export type SaveOutcome = { kind: "saved"; kept: number; total: number } | { kind: "empty" } | { kind: "private" } | { kind: "failed"; message: string }

type Listener = (...args: unknown[]) => void

export class TranscribeSession {
  private readonly room: Room
  private readonly o: Options
  private readonly taps: Taps
  private id = 0
  private stopped = false
  private timer: ReturnType<typeof setInterval> | undefined
  private queue: Promise<void> = Promise.resolve()
  private readonly tails = new Map<string, Promise<void>>()
  private readonly backlog = new Map<string, number>()
  private readonly listeners: Array<[string, Listener]> = []
  private silenced: Promise<void> | null = null
  private ended: Promise<SaveOutcome> | null = null

  private constructor(room: Room, o: Options) {
    this.room = room
    this.o = o
    this.taps = new Taps((identity, name, pcm, rate) => this.send(identity, name, pcm, rate))
  }

  /** Starts listening. Call it from the click: the audio context is made before the first await. Rejects with rust's message (no model, one already running). */
  static async begin(room: Room, o: Options): Promise<TranscribeSession> {
    const s = new TranscribeSession(room, o)
    try {
      s.id = await transcriptStart(o.uid, o.lang, (e) => {
        if (e.kind === "line") o.hooks.onLine(e.line)
        else if (e.kind === "stopped") o.hooks.onLimit(e.why)
        else if (e.kind === "skipped") o.hooks.onSkipped(e.name)
        else o.hooks.onError(e.msg)
      })
    } catch (e) {
      await s.taps.close()
      throw e
    }
    s.watch()
    void s.announce(true)
    s.timer = setInterval(() => void s.announce(true), ANNOUNCE_EVERY_MS)
    s.sync()
    return s
  }

  private watch(): void {
    const on = this.room.on.bind(this.room) as unknown as (e: string, f: Listener) => void
    for (const e of CHANGES) {
      const f: Listener = () => {
        if (e === "participantConnected") void this.announce(true)
        this.sync()
      }
      this.listeners.push([e, f])
      on(e, f)
    }
  }

  /** Says it to the room. A dropped call has no one to tell, and the library may wait on a closed connection: it is not waited for long. */
  private async announce(on: boolean): Promise<void> {
    if (String(this.room.state) !== "connected") return
    const send = this.room.localParticipant.publishData(announceBytes(on, speakerName(this.room.localParticipant.name, this.room.localParticipant.identity)) as Uint8Array<ArrayBuffer>, { reliable: true, topic: TOPIC }).catch(() => undefined)
    await Promise.race([send, new Promise<void>((done) => setTimeout(done, 2_000))])
  }

  /** Makes the taps match the room, one change at a time. */
  private sync(): void {
    this.queue = this.queue.then(() => this.apply()).catch(() => undefined)
  }

  private async apply(): Promise<void> {
    if (this.stopped) return
    const wanted = new Map<string, string>()
    const tracks = new Map<string, { name: string; track: MediaStreamTrack }>()
    for (const p of [this.room.localParticipant, ...this.room.remoteParticipants.values()]) {
      for (const pub of p.trackPublications.values()) {
        // Only the microphone: a screen share's sound under the same identity would run into the voice.
        if (String(pub.source) !== "microphone" || !pub.track || String(pub.track.kind) !== "audio") continue
        const track = pub.track.mediaStreamTrack
        wanted.set(p.identity, track.id)
        tracks.set(p.identity, { name: speakerName(p.name, p.identity), track })
      }
    }
    const plan = diffTaps(this.taps.attached(), wanted)
    for (const id of plan.detach) this.taps.detach(id)
    for (const id of plan.attach) {
      const t = tracks.get(id)
      if (t) await this.taps.attach(id, t.name, t.track).catch((e: unknown) => this.o.hooks.onError(e instanceof Error ? e.message : String(e)))
    }
    // After the person's last chunk: an end that overtook it would let that chunk open a session for someone who left.
    for (const id of plan.end) void (this.tails.get(id) ?? Promise.resolve()).then(() => transcriptEndTrack(this.id, id)).catch(() => undefined)
  }

  /** Chunks of one person go to rust one after the other. */
  private send(identity: string, name: string, pcm: Float32Array, rate: number): void {
    if (this.stopped && !this.ended) return
    const n = this.backlog.get(identity) ?? 0
    if (n >= MAX_BACKLOG) return
    this.backlog.set(identity, n + 1)
    const next = (this.tails.get(identity) ?? Promise.resolve())
      .then(() => transcriptFeed(this.id, identity, name, pcm, rate))
      .catch(() => undefined)
      .finally(() => this.backlog.set(identity, (this.backlog.get(identity) ?? 1) - 1))
    this.tails.set(identity, next)
  }

  /** Tells the room it is over. Once; the leave button waits for it before it leaves, so the message goes out first. */
  silence(): Promise<void> {
    this.silenced ??= (async () => {
      clearInterval(this.timer)
      await this.announce(false)
    })()
    return this.silenced
  }

  /** Ends it and saves. Once: later calls get the same answer. Never rejects. */
  stop(): Promise<SaveOutcome> {
    this.ended ??= this.finish()
    return this.ended
  }

  private async finish(): Promise<SaveOutcome> {
    try {
      this.stopped = true
      await this.silence()
      for (const [e, f] of this.listeners) (this.room.off as unknown as (e: string, f: Listener) => void).call(this.room, e, f)
      await this.queue
      await this.taps.close()
      await Promise.all(this.tails.values())
      const lines = await transcriptStop(this.id)
      return await this.save(lines)
    } catch (e) {
      return { kind: "failed", message: e instanceof Error ? e.message : String(e) }
    }
  }

  private async save(lines: Line[]): Promise<SaveOutcome> {
    if (!lines.length) return { kind: "empty" }
    if (!(await transcriptMaySave())) return { kind: "private" }
    try {
      const note = await eventNote(this.o.uid, this.o.title, this.o.lang)
      let out = { kept: 0, total: 0 }
      const saved = await editNote(note.path, async (text) => {
        const next = await transcriptAppend(text, lines, this.o.lang)
        out = next
        return next.kept ? next.body : null
      })
      if (!saved) return { kind: "failed", message: "the note has no room for the transcript" }
      void this.minutes(note.path, lines)
      return { kind: "saved", kept: out.kept, total: out.total }
    } catch (e) {
      return { kind: "failed", message: typeof e === "string" ? e : e instanceof Error ? e.message : "" }
    }
  }

  /** The minutes, above the transcript that is already saved. The note is read again: the person may have written in it since, and may be in it now. */
  private async minutes(path: string, lines: Line[]): Promise<void> {
    this.o.hooks.onMinutes("writing")
    setWriting(path, true)
    const added = await (async () => {
      const section = await transcriptSummary(lines, this.o.lang)
      return !!section && (await editNote(path, (text) => transcriptPlace(text, section, this.o.lang)))
    })().catch(() => false)
    setWriting(path, false)
    this.o.hooks.onMinutes(added ? "added" : "none")
  }
}
