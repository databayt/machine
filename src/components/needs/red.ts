// needs — the Delivery rows: one per repo whose `main` is red. Pure (no React, no IPC), so node can test it.
import { redSentence } from "../delivery/pure.ts"
import type { DeliveryView } from "../delivery/types.ts"
import type { Row } from "./pure.ts"

/** One `main-red` row per red repo, in the order the delivery view gives (Rust sorted it). `at` is when main turned red (0 when unknown). */
export function redRows(view: DeliveryView): Row[] {
  return view.repos
    .filter((r) => r.main.state === "red")
    .map((r) => {
      const since = r.main.since ? Date.parse(r.main.since) : Number.NaN
      const url = r.main.url && r.main.url.startsWith("https://") ? r.main.url : undefined
      return { id: `main-red:${r.repo}`, kind: "main-red", title: r.repo, source: r.repo, at: Number.isFinite(since) ? Math.floor(since / 1000) : 0, ...(url ? { url } : {}) }
    })
}

/** "main is red in <repo>, for <how long>": the bold line of a `main-red` row. */
export function redTitle(r: Row, nowMs: number, isAr: boolean): string {
  const hours = r.at > 0 ? Math.max(0, nowMs / 1000 - r.at) / 3600 : null
  return redSentence(r.title, hours, isAr)
}
