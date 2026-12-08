// docs/stations — the small builders every station page uses.
import type { FlowStep, Status, Text, Track } from "../config.ts"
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
