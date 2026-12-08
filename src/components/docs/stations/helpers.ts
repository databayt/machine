// docs/stations — the small builders every station page uses.
import type { FlowStep, Status, Text, Track } from "../config.ts"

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
