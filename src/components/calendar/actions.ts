// calendar — the TS face of mod.rs (IPC to the local Rust plugin). Empty outside the machine app.
// Errors are stable codes (see words.ts errorText). No password goes through here: the mailbox's own
// login is read from the OS store by rust, where the mail feature keeps it.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { MIN_DRAW_MINUTES } from "./config"
import type { Answer, CalEvent, CalInfo, Column, Draft, Invite } from "./types"

export async function calCalendars(address: string): Promise<CalInfo[]> {
  if (!isTauri()) return []
  return invoke<CalInfo[]>("plugin:calendar|calendars", { address })
}

/** Events and occurrences overlapping `[from, to)` (UTC instants as `2026-12-20T09:00:00Z`), in every calendar. */
export async function calEvents(address: string, from: string, to: string): Promise<CalEvent[]> {
  if (!isTauri()) return []
  return invoke<CalEvent[]>("plugin:calendar|events", { address, from, to })
}

/** What the grids draw for these `days` (`YYYY-MM-DD`): per day, the events on it in order (all-day first, then by start) with
 *  the minutes they cover and their columns, read in the zone `tz`. A slot's `index` is its place in `events`. */
export async function calColumns(events: CalEvent[], days: string[], tz: string): Promise<Column[]> {
  return invoke<Column[]>("plugin:calendar|day_columns", { events, days, zone: tz, minLength: MIN_DRAW_MINUTES })
}

/** Grants or renews (true) or ends (false) the lease on one window of events for these mailboxes; the lists come as
 *  `calendar/<scope>/…://live` (the name is `liveKey("calendar", scope, addresses.join(","), from, to)`). No payload. */
export async function calendarWatch(on: boolean, scope: string, addresses: string[], from: string, to: string): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:calendar|calendar_watch", { on, scope, addresses, from, to })
}

/** One event by its `href`; for a series, the series itself (its first occurrence). */
export async function calEvent(address: string, href: string): Promise<CalEvent> {
  return invoke<CalEvent>("plugin:calendar|event", { address, href })
}

/** Creates an event in `calendar`; the server emails the guests. */
export async function calCreate(address: string, calendar: string, draft: Draft): Promise<CalEvent> {
  return invoke<CalEvent>("plugin:calendar|create", { address, calendar, draft })
}

/** Changes an event while it still has `etag`. Rejects with `changed` when someone else changed it. */
export async function calUpdate(address: string, href: string, etag: string, draft: Draft): Promise<CalEvent> {
  return invoke<CalEvent>("plugin:calendar|update", { address, href, etag, draft })
}

export async function calRemove(address: string, href: string, etag: string): Promise<void> {
  await invoke("plugin:calendar|remove", { address, href, etag })
}

/** Answers an invitation. `ics` (its text) is filed when no calendar holds the event yet. */
export async function calRsvp(address: string, uid: string, answer: Answer, ics?: string): Promise<CalEvent> {
  return invoke<CalEvent>("plugin:calendar|rsvp", { address, uid, answer, ics: ics ?? null })
}

/** An invitation's facts from its `.ics` text; null when it holds no event. */
export async function calInvite(address: string, ics: string): Promise<Invite | null> {
  if (!isTauri()) return null
  try {
    return await invoke<Invite>("plugin:calendar|invite", { address, ics })
  } catch {
    return null
  }
}
