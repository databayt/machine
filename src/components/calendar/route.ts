// calendar — the address: the view, the day and the mailbox it names, and the link back. No React, no Tauri:
// node --test src/components/calendar/route.test.ts
import { BOXES, VIEWS, type BoxId, type View } from "./config.ts"
import { parseDay, type Day } from "./days.ts"

export interface Query {
  view: View
  day: Day
  box: BoxId
}

type Params = { get(name: string): string | null }

/** The view, day and mailbox the address names; anything missing or odd falls back (week, today, hi). */
export function readQuery(params: Params, today: Day): Query {
  const v = params.get("view")
  const view = (VIEWS as readonly string[]).includes(v ?? "") ? (v as View) : "week"
  // `item` is what the sidebar's generic leaf link carries.
  const b = params.get("box") ?? params.get("item")
  const box = BOXES.find((x) => x.id === b)?.id ?? BOXES[0].id
  return { view, day: parseDay(params.get("d")) ?? today, box }
}

export function hrefFor(lang: string, q: Query): string {
  return `/${lang}/calendar/?view=${q.view}&d=${q.day}&box=${q.box}`
}

export const addressOf = (box: BoxId): string => BOXES.find((b) => b.id === box)?.address ?? BOXES[0].address

/** The mailbox a department opens first: sales and business → sales, everyone else → hi. */
export function defaultBox(department: string | null | undefined): BoxId {
  const d = (department ?? "").trim().toLowerCase()
  return d === "sales" || d === "business" ? "sales" : "hi"
}
