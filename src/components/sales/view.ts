// sales — the views of Sales and the tab source each is drawn from (URL state, so it stays on the page).

/** The views of Sales; each is a tab of the home page gear when Sales is the selected department. */
export const VIEWS = ["today", "wave", "funnel", "templates", "pipeline", "funding", "due", "line", "chats", "doors", "out", "new", "words"] as const
export type View = (typeof VIEWS)[number]
export const viewOf = (v: string | null): View | null => VIEWS.find((x) => x === v) ?? null
/** The tab source a view is drawn for (`departments/sales/settings.json` names it): `sales-<view>`. */
export const SOURCE_PREFIX = "sales-"
export const sourceOf = (view: View): string => `${SOURCE_PREFIX}${view}`
/** The view a gear tab source draws, or null when it is no Sales source. */
export const viewOfSource = (source: string | null): View | null =>
  source && source.startsWith(SOURCE_PREFIX) ? viewOf(source.slice(SOURCE_PREFIX.length)) : null
