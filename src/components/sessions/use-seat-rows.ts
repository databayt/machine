"use client"

// sessions — the saved seat conversations (ChatGPT and the others) as rows beside the chats, ordered by time with them.
import { useEffect, useState } from "react"

import { seatThreads } from "../brainstorm/actions"
import { seatLabel, seatRowId, type SeatThreadSummary } from "../chat/seat-thread-pure"
import type { Session } from "./types"

/** A seat thread as a session row: the seat's name stands where the department's would, the time is in seconds. */
export function seatSessions(rows: readonly SeatThreadSummary[]): Session[] {
  return rows.map((r) => ({
    id: seatRowId(r),
    title: r.title || seatLabel(r.seat),
    department: seatLabel(r.seat),
    repo: null,
    driver: "web",
    created_at: Math.floor(r.updated / 1000),
    updated_at: Math.floor(r.updated / 1000),
  }))
}

export function useSeatRows(enabled: boolean): Session[] {
  const [rows, setRows] = useState<Session[]>([])
  useEffect(() => {
    if (!enabled) return
    let live = true
    void seatThreads().then((r) => live && setRows(seatSessions(r)))
    return () => {
      live = false
    }
  }, [enabled])
  return rows
}
