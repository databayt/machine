// support — the words looked up in config.ts for a case, a proposed fix and a refused send (no React, no IPC, so node can test it).
import type { Copy } from "../chat/config.ts"
import { copy } from "./config.ts"
import type { FixDry, FixView } from "./types.ts"

/** The door a case came through, in the reader's language; none when the row has no door or an unknown one. */
export function doorLabel(lang: "ar" | "en", door: string | null | undefined): string | null {
  const c = door ? (copy.doors as Record<string, Copy>)[door] : undefined
  return c ? c[lang] : null
}

/** The classifier's verdict (guide, change or both) in the reader's language; none when the row has none or an unknown one. */
export function verdictLabel(lang: "ar" | "en", kind: string | null | undefined): string | null {
  const c = kind ? (copy.verdicts as Record<string, Copy>)[kind] : undefined
  return c ? c[lang] : null
}

/** The line that says a case's plan is waiting, with its id filled in. */
export const planLine = (lang: "ar" | "en", id: string): string => copy.planWaiting[lang].replace("{id}", id)

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "")

// What a proposed fix says to do, in plain words with each person's name (or tag).
export function fixSentence(v: FixView, lang: "ar" | "en"): string {
  const name = (arg: string): string => v.people.find((p) => p.arg === arg)?.name ?? ""
  const template = (copy.fixSentences as Record<string, Copy>)[v.verb]
  if (!template) return ""
  const role = v.role ? ((copy.fixRoles as Record<string, Copy>)[v.role]?.[lang] ?? v.role) : ""
  const sections = v.sections === "all" ? copy.fixAll[lang] : (v.sections ?? "")
  return fill(template[lang], { who: name("who"), from: name("from"), to: name("to"), section: v.sectionName ?? copy.fixSectionOnly[lang], sections, role })
}

// "12 timetable slots · 2 subject links" from a dry run's counts, zero counts left out.
export function fixCountsLine(d: Pick<FixDry, "counts">, lang: "ar" | "en"): string {
  return d.counts
    .filter((c) => c.n > 0)
    .map((c) => `${c.n} ${(copy.fixCounts as Record<string, Copy>)[c.name]?.[lang] ?? c.name}`)
    .join(" · ")
}

// The sentence for a refusal word of fix.mjs (or `other`).
export const fixRefusalText = (word: string | null, lang: "ar" | "en"): string => {
  const map = copy.fixRefusals as Record<string, Copy>
  return (map[word ?? "other"] ?? map.other)[lang]
}
// The sentence for a send check's reason.
export const sendReasonText = (reason: string, lang: "ar" | "en"): string => {
  const map = copy.sendReasons as Record<string, Copy>
  return (map[reason] ?? map.other)[lang]
}
// The sentence for an error word.
export const sendErrorText = (word: string, lang: "ar" | "en"): string => {
  const map = copy.sendErrors as Record<string, Copy>
  return (map[word] ?? map.failed)[lang]
}
