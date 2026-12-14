// docs/stations — the small builders every station page uses.
import type { Block, Choice, FlowStep, Page, PageCard, Status, Text, Track } from "../config.ts"
import type { ModelId } from "../models.ts"

export const T = (en: string, ar: string): Text => ({ en, ar })
export const S = (kind: FlowStep["kind"], en: string, ar: string, code?: string, status?: Status, branches?: FlowStep["branches"]): FlowStep => ({
  kind,
  text: T(en, ar),
  ...(code ? { code } : {}),
  ...(status ? { status } : {}),
  ...(branches ? { branches } : {}),
})
export const B = (en: string, ar: string, steps: FlowStep[]) => ({ label: T(en, ar), steps })
export const R = (en: string, ar: string, code: string, status: Status): Track => ({ text: T(en, ar), code, status })
/** A card of a long chart: what happens, the detail under it, the code, and the model (`none`: plain code). */
export const K = (en: string, ar: string, note: [string, string], code: string, model: ModelId | "none" = "none", kind: FlowStep["kind"] = "step"): FlowStep => ({ kind, text: T(en, ar), note: T(...note), code, model })
/** A question of a long chart. */
export const Q = (en: string, ar: string, branches: FlowStep["branches"], code?: string): FlowStep => ({ kind: "ask", text: T(en, ar), ...(code ? { code } : {}), branches })
/** A card of a folder page: the page it opens, its mark, and one line. */
export const C = (page: string, mark: PageCard["mark"], en: string, ar: string): PageCard => ({ page, mark, text: T(en, ar) })

/**
 * A ready request of a department (a formula file in kun/departments/<d>/formulas): how it goes, what to say to start it, what it needs
 * from you and the rules it keeps. `id` is the page's id under `parent`.
 */
export const ready = (
  parent: string,
  id: string,
  title: Text,
  lead: Text,
  of: { flow: FlowStep[]; say: Text[]; needs: Text[]; rules: Text[] },
): Page => ({
  id: `${parent}-${id}`,
  parent,
  title,
  lead,
  blocks: [
    { head: T("From the request to the result", "من الطلب إلى النتيجة"), flow: of.flow },
    { head: T("Say it like this", "قلها هكذا"), items: of.say },
    { head: T("What it needs from you", "ما يحتاجه منك"), items: of.needs },
    { head: T("Its rules", "قواعده"), items: of.rules },
  ] satisfies Block[],
})

/**
 * The card of a part (subs[].card in kun/departments/<d>/pack.json) as blocks: what it owns, what goes elsewhere,
 * its two numbers, when it runs on its own, and its tabs in the department's menu.
 */
export const part = (of: { owns: Text[]; not: Text[]; numbers: Text[]; runs: Text[]; menu: Text[] }): Block[] => [
  { head: T("What it owns", "ما يملكه"), items: of.owns },
  { head: T("Not here", "ليس هنا"), items: of.not },
  { head: T("Its two numbers", "رقماه"), items: of.numbers },
  { head: T("When it runs", "متى يعمل"), items: of.runs },
  { head: T("In the menu", "في القائمة"), items: of.menu },
]

/** Ready requests (or any pages) as the choices of one select. */
export const choices = (pages: Page[]): Choice[] => pages.map(({ id, title, lead, blocks }) => ({ id, title, lead, blocks }))
