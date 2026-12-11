// host — the TS face of mod.rs (Tauri IPC). Outside the app there is nothing to read.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { HostNotice } from "./types"

export type { HostNotice }

/** What is wrong with this computer right now; null outside the app. */
export async function hostNotice(): Promise<HostNotice | null> {
  return isTauri() ? invoke<HostNotice>("plugin:host|host_notice") : null
}
