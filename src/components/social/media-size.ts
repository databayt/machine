// social — the true size of each piece of media, remembered per URL (in memory and in localStorage), so a slide lays its frame out at the
// picture's own ratio from the first paint and the second open has no shift. Also the set of URLs already shown, which skip the blur-up.
import { useSyncExternalStore } from "react"

const KEY = "kun.social.sizes"
const MAX = 300
/** The ratio a frame takes before the real one is known. */
export const DEFAULT_RATIO = 4 / 5

/** A ratio kept inside what a frame can sensibly be (a 9:16 story up to a 2.2:1 banner); anything else is no ratio. */
export const clampRatio = (w: number, h: number): number | null => (w > 0 && h > 0 && Number.isFinite(w / h) ? Math.min(2.2, Math.max(0.5, w / h)) : null)

const ratios = new Map<string, number>()
const seen = new Set<string>()
const listeners = new Set<() => void>()

try {
  const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null")
  if (raw && typeof raw === "object") for (const [u, r] of Object.entries(raw)) if (typeof r === "number" && r > 0) ratios.set(u, r)
} catch {
  /* no storage: sizes last until the page closes */
}

let timer: ReturnType<typeof setTimeout> | undefined
const persist = () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(Object.fromEntries([...ratios].slice(-MAX))))
    } catch {
      /* full or private: the memory copy stays */
    }
  }, 400)
}

/** A piece of media reported its natural size. */
export function rememberSize(url: string, w: number, h: number) {
  seen.add(url)
  const r = clampRatio(w, h)
  if (r === null || ratios.get(url) === r) return
  ratios.set(url, r)
  persist()
  listeners.forEach((l) => l())
}

export const ratioOf = (url: string | undefined): number | null => (url ? (ratios.get(url) ?? null) : null)
export const wasSeen = (url: string): boolean => seen.has(url)
export const markSeen = (url: string) => void seen.add(url)

/** The ratio of a post's frame: its first media's, else the default. Updates when the real size arrives. */
export function useRatio(url: string | undefined): number {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => ratioOf(url) ?? DEFAULT_RATIO,
    () => DEFAULT_RATIO,
  )
}
