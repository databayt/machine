// brainstorm — the TS face of mod.rs (IPC to the local Rust plugin). Empty or null outside the machine app.
// The seats are native webviews laid over the Brainstorm page's content box; these only ask Rust to
// place them and read what the page says. The sites themselves get no IPC.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import type { Event } from "../driver/types"
import type { SeatThread, SeatThreadSummary } from "../chat/seat-thread-pure"
import type { Rect, SeatList, SeatStatus, SigninResult, Turn } from "./types"

export type { Rect, Seat, SeatInfo, SeatList, SeatStatus, SigninResult, Turn } from "./types"

const P = "plugin:brainstorm|"

/** kun's seats (ChatGPT, DeepSeek, GLM, Gemini) and which are open. `missing` when kun has no adapters here. */
export async function webSeats(): Promise<SeatList> {
  if (!isTauri()) return { seats: [], missing: false }
  return invoke<SeatList>(`${P}web_seats`)
}

/** Shows the seat over `rect` (window pixels) and hides the others; call again to move or resize it. */
export async function webOpen(id: string, rect: Rect): Promise<void> {
  if (isTauri()) await invoke(`${P}web_open`, { id, rect })
}

/** Shows an in-app page (id: help | mathematics; an https kun.databayt.org address) over `rect`, hiding the seats. */
export async function webPage(id: string, url: string, rect: Rect): Promise<void> {
  if (isTauri()) await invoke(`${P}web_page`, { id, url, rect })
}

/** Opens an http(s) address in the system browser (the window has no opener of its own). */
export async function openExternal(url: string): Promise<void> {
  if (isTauri()) await invoke(`${P}web_open_external`, { url })
  else window.open(url, "_blank", "noopener,noreferrer")
}

/** Hides every seat (the page was left, or a menu is over it). Logins and conversations stay. */
export async function webHide(): Promise<void> {
  if (isTauri()) await invoke(`${P}web_hide`)
}

/** Destroys the seat's webview; its login stays on disk. */
export async function webClose(id: string): Promise<void> {
  if (isTauri()) await invoke(`${P}web_close`, { id })
}

/** What the adapter says about the open seat: ready, needs a login, limit message, busy. */
export async function webStatus(id: string): Promise<SeatStatus> {
  return invoke<SeatStatus>(`${P}web_status`, { id })
}

/** One page back while the seat is inside a sign-in; false when there is none to take, so the caller leaves the seat. */
export async function webBack(id: string): Promise<boolean> {
  return isTauri() ? invoke<boolean>(`${P}web_back`, { id }) : false
}

/** The seat's own first page again, out of a sign-in that is stuck. */
export async function webStartOver(id: string): Promise<void> {
  if (isTauri()) await invoke(`${P}web_start_over`, { id })
}

/** The conversation on the seat's page, oldest turn first. */
export async function webTranscript(id: string): Promise<Turn[]> {
  return invoke<Turn[]>(`${P}web_transcript`, { id })
}

/**
 * Asks the seat in the background (its webview stays hidden unless it is already showing) and streams the
 * usual driver events: `tool`, then `text` + `done`, or `error` (`limit: …` / `login: …`).
 */
export async function webAsk(id: string, prompt: string, onEvent: (event: Event) => void): Promise<void> {
  if (!isTauri()) throw new Error("not in the machine app")
  const channel = new Channel<Event>()
  channel.onmessage = onEvent
  await invoke(`${P}web_ask`, { id, prompt, channel })
}

/**
 * Signs the seat in from the Keychain, off-screen (macOS, kun's logins). Never rejects for a refusal: `ok` is false and
 * `reason` says why a person has to do it (`no-keychain`, `captcha`, `restricted`, …). No secret ever comes back.
 */
export async function webSignin(id: string): Promise<SigninResult> {
  if (!isTauri()) return { id, ok: false, reason: "no-keychain" }
  return invoke<SigninResult>(`${P}web_signin`, { id })
}

/** The home chats kept on a seat (ChatGPT and the others), newest first. Empty outside the app or from an older one. */
export async function seatThreads(): Promise<SeatThreadSummary[]> {
  if (!isTauri()) return []
  return invoke<SeatThreadSummary[]>(`${P}seat_threads`).catch(() => [])
}

/** One saved seat conversation with both sides' turns; null when it is not kept (or an older app). */
export async function seatThread(id: string): Promise<SeatThread | null> {
  if (!isTauri()) return null
  return invoke<SeatThread | null>(`${P}seat_thread`, { id }).catch(() => null)
}

/** Live voice on the ChatGPT seat (machine#192): what the page reports while the call runs. */
export interface SeatVoiceState {
  active: boolean
  level: number
  limit: string | null
}

/** Briefs ChatGPT with the company brain, then starts its voice mode in the hidden seat. Rejects with the reason. */
export async function seatVoiceStart(o: { dept?: string; repo?: string; lang: "ar" | "en"; privateChat?: boolean }): Promise<void> {
  if (!isTauri()) throw new Error("not in the app")
  await invoke(`${P}web_voice_start`, { dept: o.dept ?? null, repo: o.repo ?? null, lang: o.lang, private: !!o.privateChat })
}

export async function seatVoiceState(): Promise<SeatVoiceState> {
  return invoke<SeatVoiceState>(`${P}web_voice_state`)
}

export async function seatVoiceMute(on: boolean): Promise<void> {
  await invoke(`${P}web_voice_mute`, { on })
}

/** Ends the call; resolves with the spoken turns (without the briefing). */
export async function seatVoiceEnd(): Promise<{ role: string; text: string }[]> {
  return invoke<{ role: string; text: string }[]>(`${P}web_voice_end`)
}

/** The step the voice start is on (for the overlay's status line while ChatGPT is being briefed). */
export async function seatVoiceProgress(): Promise<string> {
  return invoke<string>(`${P}web_voice_progress`)
}
