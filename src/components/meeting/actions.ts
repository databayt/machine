// meeting — the TS face of rust.rs. `join` asks kun for a ticket (a LiveKit URL and a token) for the room
// named from the event's UID; the media itself goes browser to LiveKit, through `livekit-client`.
import { invoke } from "@tauri-apps/api/core"

import type { MeetTicket } from "./types"

/** Rejects with a string (503: "meetings are not set up on kun yet"). */
export async function meetJoin(uid: string): Promise<MeetTicket> {
  return invoke<MeetTicket>("plugin:meeting|join", { uid })
}
