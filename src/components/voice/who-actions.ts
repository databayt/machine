// voice — the TS face of actions_who.rs: the voice-learning switch (machine#242). Not server actions.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { VoiceIdStatus } from "./types"

export async function voiceIdStatus(): Promise<VoiceIdStatus | null> {
  if (!isTauri()) return null
  return invoke<VoiceIdStatus>("plugin:voice|voice_id_status")
}

/** Turns learning and scoring on or off; off keeps what was learned. Resolves with the new status. */
export async function voiceIdSet(on: boolean): Promise<VoiceIdStatus> {
  return invoke<VoiceIdStatus>("plugin:voice|voice_id_set", { on })
}

/** Deletes what was learned. Resolves with the new status. */
export async function voiceIdForget(): Promise<VoiceIdStatus> {
  return invoke<VoiceIdStatus>("plugin:voice|voice_id_forget")
}
