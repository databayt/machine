// voice — the TS face of the turn log (turnlog.rs). Not a server action. A failed log never breaks a voice turn.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { TurnRowInput } from "./turn-pure"

/** Appends one row of numbers to the turn log on this computer; a no-op outside the app, and it never throws. */
export async function logTurn(row: TurnRowInput): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:voice|voice_turn_log", { row })
  } catch {
    // a full disk or a closed window: the turn goes on
  }
}
