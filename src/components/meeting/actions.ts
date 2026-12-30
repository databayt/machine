// meeting — the TS face of mod.rs. `join` asks kun for a ticket (a LiveKit URL and a token) for the room
// named from the event's UID; the media itself goes browser to LiveKit, through `livekit-client`.
import { invoke } from "@tauri-apps/api/core"

import { MEET_LOCATION, meetingLocation, withGuestLine, withUid } from "./pure"
import type { MeetLink, MeetTicket } from "./types"

/** Rejects with a string (503: "meetings are not set up on kun yet"). */
export async function meetJoin(uid: string): Promise<MeetTicket> {
  return invoke<MeetTicket>("plugin:meeting|join", { uid })
}

/** The guest link of the meeting of event `uid`, made before the event is saved. Rejects with a string. */
export async function meetLink(uid: string, lang: string): Promise<MeetLink> {
  return invoke<MeetLink>("plugin:meeting|link", { uid, lang })
}

/**
 * A meeting that is only the switch's words gets its guest link: the link goes in the place and,
 * once, in the notes. Any other place is left alone, and so is everything when kun cannot be
 * reached or has no meetings: the team still joins in the app.
 */
export async function withGuestLink<T extends { location: string; description: string }>(draft: T, uid: string, lang: string): Promise<T> {
  if (draft.location !== MEET_LOCATION) return draft
  try {
    const { guestUrl } = await meetLink(uid, lang)
    if (!/^https:\/\//.test(guestUrl)) return draft
    const full = withUid(guestUrl, uid)
    // A place holds 300 characters: with another calendar's long uid the link goes there without it.
    const location = meetingLocation(full)
    return { ...draft, location: location === MEET_LOCATION ? meetingLocation(guestUrl) : location, description: withGuestLine(draft.description, full) }
  } catch {
    return draft
  }
}
