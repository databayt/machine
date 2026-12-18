// docs/net-offers — what the home screen offers where you stand: the quick actions and the gear's tabs of a department, from kun's packs
// (stations/net-offers.fixture.ts), narrowed as the app narrows them. No React. (node --test src/components/docs/net-pure.test.ts)
import { tabFits } from "../gear/pure.ts"
import type { Text } from "./config.ts"
import type { Case } from "./net-pure.ts"
import { OFFERS } from "./stations/net-offers.fixture.ts"

export interface Action {
  id: string
  label: Text
  /** What a tap does: opens a page, runs a tool here, fills a ready request, or sends its prompt through the gate (chat/chat-options.ts pickOption). */
  kind: string
  route?: string
  subs?: string[]
  repos?: string[]
}
export interface Choice {
  key: string
  label: Text
  first?: string
  options: { id: string; label: Text }[]
}
export interface Tab {
  id: string
  label: Text
  when?: { subs?: string[]; repos?: string[]; blocks?: string | string[] }
  /** Its choices; none for a tab that shows a list. */
  groups: Choice[]
}
export interface Offers {
  actions: Action[]
  tabs: Tab[]
}

type Place = Pick<Case, "dept" | "repo" | "sub" | "block">

export const actionsAt = (p: Place): Action[] =>
  (OFFERS[p.dept]?.actions ?? []).filter((a) => (!a.repos || (p.repo !== null && a.repos.includes(p.repo))) && (!a.subs || !p.sub || a.subs.includes(p.sub)))

export const tabsAt = (p: Place): Tab[] =>
  (OFFERS[p.dept]?.tabs ?? []).filter((t) => {
    const blocks = t.when?.blocks
    const when = t.when ? { subs: t.when.subs ?? null, repos: t.when.repos ?? null, blocks: typeof blocks === "string" ? ("any" as const) : (blocks ?? null) } : null
    return tabFits({ when }, { sub: p.sub ?? "", repo: p.repo ?? "", block: p.block ?? "" })
  })

export const actionOf = (c: Case): Action | undefined => (c.action ? actionsAt(c).find((a) => a.id === c.action) : undefined)
export const tabOf = (c: Case): Tab | undefined => (c.tab ? tabsAt(c).find((t) => t.id === c.tab) : undefined)

/** What a tab's choice stands on: yours, else the one it opens with. */
export const choiceOf = (c: Case, g: Choice): string | null => (g.options.some((o) => o.id === c.picks[g.key]) ? c.picks[g.key]! : (g.first ?? null))
