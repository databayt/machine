// voice — the speech model before a conversation starts (machine#217): whether it must be downloaded first, how far the
// download is, and waiting for a download that is already running. No React, no IPC: the caller passes the IPC in
// (node --test src/components/voice/converse-model.test.ts).
import type { ModelEvent, VoiceStatus } from "./types"

/** How far the download is: a percent, or `null` while a download someone else started is waited for. */
export type ModelFetch = { percent: number | null }

/** Whisper is built in and the default model is not on disk yet. */
export const needsModel = (status: VoiceStatus | null): boolean => !!status && status.built && !status.model_ready

/** The percent of a download event. Verifying and ready are the end. */
export const modelPercent = (e: ModelEvent): number => (e.kind === "downloading" ? Math.min(100, Math.max(0, Math.round(e.percent))) : 100)

/** Rust's answer when a download is already running (`VoiceError::Busy` in `types.rs`, sent as its message). */
export const isAlreadyDownloading = (err: unknown): boolean => String(err).includes("already downloading")

/** The status line during the download. */
export const fetchLabel = (f: ModelFetch, text: string): string => (f.percent === null ? `${text}…` : `${text} ${f.percent}%`)

/** The IPC and the clock, passed in so node can test the flow. */
export type ModelIo = {
  status: () => Promise<VoiceStatus | null>
  download: (onEvent: (e: ModelEvent) => void) => Promise<void>
  /** The pause between two looks at a download someone else runs. */
  wait: (ms: number) => Promise<void>
  /** False once the screen closed: stop waiting. */
  alive: () => boolean
}

const POLL_MS = 1500

/**
 * Puts the speech model on disk before a conversation starts, telling `show` how far it is (`null` when done). It does
 * nothing when the model is there, or when voice is not built (the start then says so). A download that is already
 * running (dictation's first hold, or this screen closed and opened again) is waited for instead of failing.
 */
export async function ensureModel(io: ModelIo, show: (f: ModelFetch | null) => void): Promise<void> {
  if (!needsModel(await io.status())) return
  show({ percent: 0 })
  try {
    await io.download((e) => show({ percent: modelPercent(e) }))
  } catch (err) {
    if (!isAlreadyDownloading(err)) throw err
    show({ percent: null })
    while (io.alive() && needsModel(await io.status())) await io.wait(POLL_MS)
  } finally {
    show(null)
  }
}
