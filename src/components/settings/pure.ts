// settings — the small decisions the settings make. Pure: no React, no IPC (node --test src/components/settings/pure.test.ts).
import type { Settings } from "./types.ts"

/** Whether the New tab starts by itself: it only does when it may ask first and may start by itself. */
export function autoStarts(s: Pick<Settings, "askFirst" | "autoStart">): boolean {
  return s.askFirst && s.autoStart
}
