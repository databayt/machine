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
  /** The screen's short name (`chat`, `settings/voice`). */
  screen?: string
  /** The messages on screen, oldest first; null or empty when none may go. */
  chat?: ChatLine[] | null
  /** Whether the chat is private now. Always sent: Rust reads an absent value as private. */
  privateChat?: boolean
}

type ChatLine = { role: "user" | "assistant"; text: string }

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
    screen: o.screen ?? null,
    chat: o.chat ?? null,
    privateChat: o.privateChat ?? true,
    utcOffsetMin: -new Date().getTimezoneOffset(),
    onEvent: channel,
  })
}

/** Asks Rust to open the microphone and the speaker for the conversation; false: the page opens its own. */
export async function converseSound(session: number): Promise<boolean> {
  return invoke<boolean>("plugin:voice|voice_converse_sound", { session }).catch(() => false)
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

/** Replaces the conversation's snapshot of the chat on screen; with `privateChat` true it clears it. */
export async function converseChat(session: number, chat: ChatLine[], privateChat: boolean): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:voice|voice_converse_chat", { session, chat, privateChat })
}
