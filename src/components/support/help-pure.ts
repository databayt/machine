// support — what the channels, guides, videos, gaps and reports views say (no React, no IPC, so node can test it).
import type { Copy } from "../chat/config.ts"
import type { L } from "../gear/pure.ts"
import { helpCopy } from "./config-help.ts"
import type { Channel, Gap, Report } from "./types.ts"

/** Starts a department formula in the chat: the formula id and the request's sentence (the issue link or the case id is in it, never a name). */
export type StartSupportFormula = (formula: string, sentence: L) => void

export const FORMULA = { decide: "support.desk.reports", fix: "support.desk.fix", record: "support.knowledge.record" } as const

/** `hogwarts#12`: how a report is named everywhere (its issue link, never a person). */
export const reportRef = (r: Pick<Report, "repo" | "number">): string => `${r.repo}#${r.number}`

/** A sentence of the copy with `{ref}` filled in, in both languages. */
export const sentence = (c: Copy, ref: string): L => ({ en: c.en.replace("{ref}", ref), ar: c.ar.replace("{ref}", ref) })

/** Door health as the tone of its dot: working, failing, or not known. */
export const doorTone = (c: Pick<Channel, "ok">): "ok" | "fail" | "none" => (c.ok === true ? "ok" : c.ok === false ? "fail" : "none")

/** The words of a door's health: its state, then why when it is not working. */
export function doorWords(c: Pick<Channel, "ok" | "reason">): { state: Copy; why: Copy | null } {
  const state = c.ok === true ? helpCopy.doorWorking : c.ok === false ? helpCopy.doorFailing : helpCopy.doorUnknown
  const why = c.ok === true || !c.reason ? null : ((helpCopy.reasons as Record<string, Copy>)[c.reason] ?? null)
  return { state, why }
}

/** A door's name; an unknown door shows as its key. */
export const doorName = (door: string): Copy => (helpCopy.doors as Record<string, Copy>)[door] ?? { en: door, ar: door }

/** The doors a channels tab draws: `whatsapp` and `chatbot` one door each; `doors` the report and the help center; `health` all four. */
export function doorsOf(view: "whatsapp" | "chatbot" | "doors" | "health", all: Channel[]): Channel[] {
  const keep: Record<typeof view, string[]> = { whatsapp: ["whatsapp"], chatbot: ["chatbot"], doors: ["report", "help"], health: ["whatsapp", "chatbot", "report", "help"] }
  return all.filter((c) => keep[view].includes(c.door))
}

/** `2:10` for 130 seconds; empty when the length is unknown. */
export function clock(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return ""
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/** `3×` for a question asked three times; nothing for one. */
export const timesAsked = (g: Pick<Gap, "count">): string => (g.count > 1 ? `${g.count}×` : "")

/** The empty-list sentence of a reports tab. */
export const emptyReports = (state: "open" | "accepted" | "fixing"): Copy => (state === "open" ? helpCopy.noReports : state === "accepted" ? helpCopy.noAccepted : helpCopy.noFixing)

/** A report lane's name; an unknown lane shows as itself. */
export const laneName = (lane: string): Copy => (helpCopy.lanes as Record<string, Copy>)[lane] ?? { en: lane, ar: lane }
