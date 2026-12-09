"use client"

// calendar — one window of events for some mailboxes, kept current: it loads once, then Rust reads the calendars every
// five minutes while this window holds the lease and sends the lists only when they changed. The value has one entry per
// address, in order: that mailbox's events, or null when its read failed (not connected). `scope` names the screen, so two
// screens reading the same window never end each other's lease.
import { liveKey } from "@/lib/live-lease"
import { useLive, type UseLive } from "@/lib/use-live"

import { calEvents, calendarWatch } from "./actions"
import type { CalEvent } from "./types"

/** The producer's interval, and so the lease's renewal and the clock's tick. */
export const DAY_EVENTS_MS = 300_000

export function useDayEvents(scope: string, addresses: readonly string[], from: string, to: string, enabled: boolean): UseLive<(CalEvent[] | null)[]> {
  const list = [...addresses]
  return useLive<(CalEvent[] | null)[]>({
    event: `${liveKey("calendar", scope, list.join(","), from, to)}://live`,
    load: () => Promise.all(list.map((a) => calEvents(a, from, to).catch(() => null))),
    watch: (on) => calendarWatch(on, scope, list, from, to),
    renewMs: DAY_EVENTS_MS,
    enabled: enabled && list.length > 0,
  })
}
