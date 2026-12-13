// voice — the TS face of the converse commands (CONVERSE.md). Not server actions.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import type { ConverseEvent } from "./converse-pure"

export interface ConverseStart {
  lang: "ar" | "en" | null
  dept?: string
  repo?: string
  /** The sub-department and block selected: the brain looks there first, then wider. */
  sub?: string
  block?: string
  history?: { role: "user" | "assistant"; text: string }[]
  /** The chat holds client data: Rust refuses the start. */
  privateChat?: boolean
}

/** Whether this chat's department may talk live at all: one that works on private data never does. Rust checks again at every start. */
export async function liveAllowed(dept?: string): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>("plugin:voice|voice_live_allowed", { dept: dept ?? null }).catch(() => false)
}

/** Starts a live conversation; every event arrives on `onEvent`. Resolves with the session id. */
export async function converseStart(o: ConverseStart, onEvent: (e: ConverseEvent) => void): Promise<number> {
  if (!isTauri()) throw new Error("not in the app")
  const channel = new Channel<ConverseEvent>()
  channel.onmessage = onEvent
  return invoke<number>("plugin:voice|voice_converse_start", {
    lang: o.lang,
    dept: o.dept ?? null,
    repo: o.repo ?? null,
    sub: o.sub ?? null,
    block: o.block ?? null,
    history: (o.history ?? []).slice(-20),
    private: !!o.privateChat,
    onEvent: channel,
  })
}

/** Mic samples (mono f32) at the capture context's rate; same raw-body shape as `transcribe`. */
export async function converseFeed(session: number, pcm: Float32Array, sampleRate: number): Promise<void> {
  const body = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  await invoke("plugin:voice|voice_converse_feed", body, {
    headers: { "x-session": String(session), "x-rate": String(sampleRate) },
  })
}

/** Whether reply audio is audible now: barge-in only counts while true. */
export async function conversePlayback(session: number, playing: boolean): Promise<void> {
  await invoke("plugin:voice|voice_converse_playback", { session, playing })
}

export async function converseInterrupt(session: number): Promise<void> {
  await invoke("plugin:voice|voice_converse_interrupt", { session })
}

export async function converseMute(session: number, muted: boolean): Promise<void> {
  await invoke("plugin:voice|voice_converse_mute", { session, muted })
}

export async function converseStop(session: number): Promise<void> {
  await invoke("plugin:voice|voice_converse_stop", { session })
}
