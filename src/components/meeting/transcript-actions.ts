// meeting — the transcript's IPC (rust: transcript.rs). Not server actions; outside the app these do nothing useful.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import { headerValue } from "./transcript-pure"
import type { Appended, Line, TranscriptEvent } from "./types"

/** Starts a transcript of the room of event `uid`; every finished sentence reaches `onEvent`. Rejects with a string (no model, one already running). */
export async function transcriptStart(uid: string, lang: string, onEvent: (e: TranscriptEvent) => void): Promise<number> {
  const channel = new Channel<TranscriptEvent>()
  channel.onmessage = onEvent
  return invoke<number>("plugin:meeting|transcript_start", { uid, lang, onEvent: channel })
}

/** About 100 ms of one person's audio (mono f32 at `rate`); the raw body is the samples, the headers say whose they are. */
export async function transcriptFeed(id: number, track: string, name: string, pcm: Float32Array, rate: number): Promise<void> {
  const body = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  await invoke("plugin:meeting|transcript_feed", body, {
    headers: { "x-transcript": String(id), "x-track": headerValue(track), "x-name": headerValue(name), "x-rate": String(rate) },
  })
}

/** A person left the room: rust decodes their last words and frees their place. */
export async function transcriptEndTrack(id: number, track: string): Promise<void> {
  await invoke("plugin:meeting|transcript_end_track", { id, track })
}

/** Ends the transcript and returns every line, in time order. */
export async function transcriptStop(id: number): Promise<Line[]> {
  return invoke<Line[]>("plugin:meeting|transcript_stop", { id })
}

/** Whether the person's department lets a transcript be written into the note (a private one does not). */
export async function transcriptMaySave(): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>("plugin:meeting|transcript_may_save")
}

/** The note's text with the transcript added (rust sorts and formats it, and refuses in a private department). */
export async function transcriptAppend(existing: string, lines: Line[], lang: string): Promise<Appended> {
  return invoke<Appended>("plugin:meeting|transcript_append", { existing, lines, lang })
}

/** The minutes of a saved transcript as a section for its note, by the person's own Claude; null when there are none. */
export async function transcriptSummary(lines: Line[], lang: string): Promise<string | null> {
  return invoke<string | null>("plugin:meeting|transcript_summary", { lines, lang })
}

/** The note's text with that section above its transcript; null when it has no place there. */
export async function transcriptPlace(existing: string, section: string, lang: string): Promise<string | null> {
  return invoke<string | null>("plugin:meeting|transcript_place", { existing, section, lang })
}
