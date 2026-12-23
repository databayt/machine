// door — the TS face of mod.rs. The door itself runs in Rust from app start; this only reads its state.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { BusImage, DoorStatus, PanelAnswer } from "./types"

export type { DoorStatus }

/** Whether the spool door is open (fresh heartbeat) and how many requests wait or run; null outside the app. */
export async function doorStatus(): Promise<DoorStatus | null> {
  if (!isTauri()) return null
  return invoke<DoorStatus>("plugin:door|door_status")
}

// ---- the bus: results into the chat, a picture, a stop ----

/** One picture through a seat (Gemini or ChatGPT): can take minutes. `department` is the chat's (Rust refuses a private one). */
export async function busImage(a: { jobId: string; prompt: string; seat?: string | null; ratio?: string | null; department?: string | null; repo?: string | null; private?: boolean | null }): Promise<BusImage> {
  if (!isTauri()) throw new Error("not in the machine app")
  return invoke<BusImage>("plugin:door|bus_image", { jobId: a.jobId, prompt: a.prompt, seat: a.seat ?? null, ratio: a.ratio ?? null, department: a.department ?? null, repo: a.repo ?? null, private: a.private ? true : null })
}

/** One question to several agents and chat sites, read only. The chat's Stop ends it (the promise rejects with "stopped"). */
export async function askPanel(a: { jobId: string; prompt: string; targets: string[]; repo?: string | null; department?: string | null; private?: boolean }): Promise<PanelAnswer[]> {
  if (!isTauri()) throw new Error("not in the machine app")
  return invoke<PanelAnswer[]>("plugin:door|panel", { jobId: a.jobId, prompt: a.prompt, targets: a.targets, repo: a.repo ?? null, department: a.department ?? null, private: a.private ? true : null })
}

/** Stops a bus run by its job id. False when it was not running. */
export async function busStop(jobId: string): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>("plugin:door|bus_stop", { jobId })
}

/** A picture file as a `data:` URL for the chat; null when it cannot be read. */
export async function busPicture(path: string): Promise<string | null> {
  if (!isTauri()) return null
  return invoke<string | null>("plugin:door|bus_picture", { path }).catch(() => null)
}

/** Listens for `bus://result` (the payload is untrusted: validate it). Resolves to the unsubscribe. */
export async function onBusResult(fn: (payload: unknown) => void): Promise<() => void> {
  if (!isTauri()) return () => {}
  const { listen } = await import("@tauri-apps/api/event")
  return listen<unknown>("bus://result", (e) => fn(e.payload))
}
