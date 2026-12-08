// ondevice — the TS face of ondevice/rust.rs (Tauri IPC). Not server actions. Outside the app everything is unavailable.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { fail, sane } from "../front/reply"
import type { FrontAsk, FrontReply, FrontSource } from "../front/types"
import type { LocalStatus } from "./types"

/** Where the download is; null outside the app or when the app cannot say. */
export async function localStatus(): Promise<LocalStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<LocalStatus>("plugin:ondevice|local_status")
  } catch {
    return null
  }
}

/** Start, resume, or time the installed model again. Returns the state it begins in. */
export async function localInstall(): Promise<LocalStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<LocalStatus>("plugin:ondevice|local_install")
  } catch {
    return null
  }
}

export async function localPause(): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:ondevice|local_pause")
  } catch {
    // nothing to pause
  }
}

/** Deletes what the feature downloaded. Rejects with `busy` while a download runs. */
export async function localRemove(): Promise<LocalStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<LocalStatus>("plugin:ondevice|local_remove")
  } catch {
    return null
  }
}

/** The one job of this computer's model: the decision (it writes no brief). Never rejects. */
export async function localCall(ask: FrontAsk): Promise<FrontReply> {
  if (ask.op !== "decide") return fail("no_brief")
  if (!isTauri()) return fail("offline")
  try {
    return sane(await invoke<unknown>("plugin:ondevice|local_call", { op: ask.op, text: ask.text, dept: ask.dept ?? null }))
  } catch {
    return fail("error")
  }
}

/** The 2B on this computer. One slot and slow: the flow asks it one thing at a time. */
export const local: FrontSource = { name: "local", serial: true, noBrief: true, call: localCall }
