// sales — what a school's row starts in the chat: a department formula and the CRM slot of the record.
import { type Composed, type L, CRM_RE } from "../gear/pure.ts"

/** The department formulas a school's row can start in the chat, in the menu's order. */
export const ROW_FORMULAS = [
  { key: "quote", id: "sales.quote.school" },
  { key: "proposal", id: "sales.proposal.write" },
  { key: "qualify", id: "sales.lead.qualify" },
] as const
export type RowFormulaKey = (typeof ROW_FORMULAS)[number]["key"]

/** The CRM slot for a company: the record id only, never a name, phone or message. */
export const crmSlot = (companyId: string): string => `twenty:company:${companyId}`

/** What the gear composes when a row starts a formula: the formula and the `crm` slot; null when the id is not a company id. */
export function rowCompose(formula: string, companyId: string, sentence: L): Composed | null {
  const crm = crmSlot(companyId)
  if (!/^[0-9a-f-]{36}$/i.test(companyId) || !CRM_RE.test(crm)) return null
  return { formula, route: null, record: crm, picks: {}, set: { crm }, sentence, keywords: [], tools: [], workflow: null, missing: [] }
}
