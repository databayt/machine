"use client"

// notes — the list of notes, reloaded when rust reports a sync changed something (`notes:changed`).
// `onNotesChanged` lets the open editor hear the same event. Both are empty outside the app.
import { isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { useCallback, useEffect, useState } from "react"

import { notesList } from "./actions"
import { NOTES_CHANGED_EVENT } from "./config"
import { sortNotes } from "./pure"
import type { NoteFile, SyncReport } from "./types"

/** Calls `f` on every `notes:changed`. Returns the unsubscribe. */
export function onNotesChanged(f: (r: SyncReport) => void): () => void {
  if (!isTauri()) return () => {}
  let live = true
  let off: (() => void) | null = null
  void listen<SyncReport>(NOTES_CHANGED_EVENT, (e) => f(e.payload)).then((u) => {
    if (live) off = u
    else u()
  })
  return () => {
    live = false
    off?.()
  }
}

/** The notes, newest first; null until the first answer (and when `enabled` is false). `reload` asks again now. */
export function useNotes(enabled: boolean): { notes: NoteFile[] | null; reload: () => void } {
  const [notes, setNotes] = useState<NoteFile[] | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!enabled) return
    let live = true
    notesList()
      .then((l) => live && setNotes(sortNotes(l)))
      .catch(() => live && setNotes((n) => n ?? []))
    return () => {
      live = false
    }
  }, [enabled, version])

  useEffect(() => (enabled ? onNotesChanged(reload) : undefined), [enabled, reload])

  return { notes: enabled ? notes : null, reload }
}
