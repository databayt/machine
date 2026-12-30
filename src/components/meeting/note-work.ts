// meeting — what is still being written into a note after the room is left: Claude's minutes. The room's page is gone by then,
// so the note's page asks here. Kept in memory only: the note itself holds everything that matters.
import { useSyncExternalStore } from "react"

const writing = new Set<string>()
const hearers = new Set<() => void>()

/** The minutes of the note at `path` are being written, or are done (added or not). */
export function setWriting(path: string, on: boolean): void {
  if (on) writing.add(path)
  else writing.delete(path)
  for (const f of [...hearers]) f()
}

const hear = (f: () => void) => {
  hearers.add(f)
  return () => void hearers.delete(f)
}

/** Whether Claude is writing the minutes of this note now. */
export const useWriting = (path: string): boolean =>
  useSyncExternalStore(
    hear,
    () => writing.has(path),
    () => false,
  )
