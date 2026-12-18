// computer — the TS face of the dive plugin for Settings > Computer (IPC to Rust).
import { invoke, isTauri } from "@tauri-apps/api/core"
import { listen, type UnlistenFn } from "@tauri-apps/api/event"

import type { DiveStatus, Notice, Pane, Planner } from "../dive/types"

/** Null outside the machine app and on any failure. */
export async function diveStatus(): Promise<DiveStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<DiveStatus>("plugin:dive|dive_status")
  } catch {
    return null
  }
}

/** Rejects with the reason (not in this build, the switch could not be saved). */
export const diveSet = (on: boolean): Promise<DiveStatus> => invoke<DiveStatus>("plugin:dive|dive_set", { on })

/** Who plans from the next request on. */
export const divePlanner = (planner: Planner): Promise<DiveStatus> => invoke<DiveStatus>("plugin:dive|dive_planner", { planner })

/** `app` null forgets every app. */
export const diveForget = (app: string | null): Promise<DiveStatus> => invoke<DiveStatus>("plugin:dive|dive_forget", { app })

export const diveOpen = (pane: Pane): Promise<void> => invoke<void>("plugin:dive|dive_open", { pane })

/** The request's number, or null when the words were only "stop". Rejects with the reason it cannot start. */
export const diveAsk = (text: string): Promise<number | null> => invoke<number | null>("plugin:dive|dive_ask", { text })

export const diveStop = (): Promise<boolean> => invoke<boolean>("plugin:dive|dive_stop")

/** Every change of a request. */
export function onDive(f: (n: Notice) => void): Promise<UnlistenFn> {
  return listen<Notice>("dive://update", (e) => f(e.payload))
}
