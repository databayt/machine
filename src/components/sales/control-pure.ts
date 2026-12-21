// sales — the pure half of a lane's switch: which control the lane has, what the loop config says about it, and what a refusal means. No DOM
// (node --test src/components/sales/control-pure.test.ts).
import { type LoopDoc, isConflict, isForbidden } from "../docs/loop-switches-pure.ts"
import type { LaneControl } from "./types.ts"

export const CAP_MAX = 10

/** The lane's switch, or null when nothing runs in the lane yet (an older file has no `control`). */
export const controlOf = (row: { control?: LaneControl | null }): LaneControl | null => row.control ?? null

/** The brand and network a loop control switches; null for any other control. */
export const loopOf = (c: LaneControl): { brand: string; network: string } | null => (c.kind === "loop" && c.brand && c.network ? { brand: c.brand, network: c.network } : null)

/** The key of the job a job control runs; null for any other control. */
export const jobKeyOf = (c: LaneControl): string | null => (c.kind === "job" && c.key ? c.key : null)

/** Whether the network of a brand is on in the loop config; null when the config does not list it. */
export const networkOn = (doc: LoopDoc | null, brand: string, network: string): boolean | null => doc?.config.brands[brand]?.networks[network]?.on ?? null

/** The loop's daily limit; null when the config holds none. */
export function dailyCapOf(doc: LoopDoc | null): number | null {
  const v = doc?.config.numbers.dailyCap
  return typeof v === "number" ? v : null
}

/** What was typed as a daily limit: a whole number from 0 to 10, or null. */
export function parseCap(raw: string): number | null {
  const s = raw.trim()
  if (!/^\d{1,3}$/.test(s)) return null
  const n = Number(s)
  return n >= 0 && n <= CAP_MAX ? n : null
}

/** Whether a change starts or raises sending: only those ask a yes first; turning off or lowering never does. */
export const startsSending = (was: boolean | number | null, now: boolean | number): boolean => (typeof now === "boolean" ? now && was !== true : typeof was === "number" ? now > was : now > 0)

export type Refusal = "changed" | "whatsapp_closed" | "forbidden" | "cap" | "other"

/** What the loop config's refusal means in words a person reads. */
export function refusalOf(e: unknown): Refusal {
  const body = (e && typeof e === "object" ? (e as { body?: unknown }).body : null) as { error?: unknown } | null
  const text = typeof e === "string" ? e : e instanceof Error ? e.message : ""
  if (body?.error === "whatsapp_closed" || /whatsapp_closed/.test(text)) return "whatsapp_closed"
  if (isConflict(e)) return "changed"
  if (isForbidden(e)) return "forbidden"
  const status = e && typeof e === "object" ? (e as { status?: unknown }).status : null
  if (status === 400) return "cap"
  return "other"
}

/** The verbs a job switch offers now: run when the row allows it, and pause or resume by the job's state. */
export function jobVerbs(f: { paused: boolean; actions: string[] }): { run: boolean; loop: "pause" | "resume" | null } {
  const verb = f.paused ? "resume" : "pause"
  return { run: f.actions.includes("run"), loop: f.actions.includes(verb) ? verb : null }
}
