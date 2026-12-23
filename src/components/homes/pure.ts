// homes — which view a tab source draws, and the small formatting the three views share.
// Pure (node --test src/components/homes/pure.test.ts).

export type HomesView = "homes" | "posts" | "jobs"

const VIEWS: Record<string, HomesView> = { "mkan-homes": "homes", "mkan-posts": "posts", "mkan-jobs": "jobs" }
export const homesViewOfSource = (source: string | null): HomesView | null => (source !== null && Object.hasOwn(VIEWS, source) ? VIEWS[source] : null)

/** The hour and minute of an ISO time, on this computer's clock; empty when it is not one. */
export function clock(at: string | null): string {
  const d = at ? new Date(at) : null
  if (!d || Number.isNaN(d.getTime())) return ""
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** The pictures of a home: the live ones, else the local board of the made ones (a path on this Mac). */
export function picturesOf(home: { urls: string[]; board: string | null }): { urls: string[]; board: string | null } {
  return home.urls.length ? { urls: home.urls, board: null } : { urls: [], board: home.board }
}

/** How long until the list is read again: soon after an action or while photos are being made, else never. */
export const refreshMs = (running: boolean, justActed: boolean): number | null => (running || justActed ? 15_000 : null)
