// How loud the microphone is while dictation records, for the bar at the cursor. A store outside React: it changes
// twenty times a second and only the bar listens. null: not recording.

type Listener = (level: number | null) => void

let now: number | null = null
const listeners = new Set<Listener>()

export function setLevel(level: number | null): void {
  now = level
  listeners.forEach((l) => l(level))
}

/** Called at once with the level now, then on every change. Returns the unsubscribe. */
export function onLevel(listener: Listener): () => void {
  listeners.add(listener)
  listener(now)
  return () => void listeners.delete(listener)
}
