// gabriel — what a person says to a plan that runs: "how is it going?", "stop", "change step 3 to …". Read here and answered from the
// run's own state, so no model is waited for. Pure: no React, no IPC (node --test src/components/gabriel/control.test.ts).
import { runCopy } from "./run-config.ts"
import { runLine } from "./run-pure.ts"
import type { PlanRun, StepChange } from "./types.ts"

export type Control = { kind: "status" } | { kind: "stop" } | { kind: "change"; n: number; text: string }

// Whole short sentences only: "stop the invoice emails" is work, "stop" is not.
const STATUS = [
  /^(?:so )?(?:how(?:'|’)?s| how is|how is) (?:it|the plan|that|everything) going$/i,
  /^(?:where are we|what(?:'|’)?s (?:the status|happening|running)|(?:plan )?status|progress|any progress|is it done(?: yet)?)$/i,
  /^(?:كيف (?:يسير|تسير|ماشي|ماشية)(?: (?:العمل|الخطة|الأمر|الشغل))?|(?:أين|اين|وين) وصل(?:نا|ت)|ما (?:الوضع|الحالة)|(?:هل )?(?:انتهى|انتهت|خلص|خلصت)(?: (?:العمل|الخطة))?|الحالة)$/,
]
const STOP = [/^(?:stop|cancel|halt)(?: (?:it|that|the plan|everything|the run|now))?$/i, /^(?:توقف|توقّف|أوقف|اوقف|أوقفها|اوقفها|أوقفه|اوقفه|قف)(?: (?:الخطة|العمل|كل شيء|الآن|الان))?$/]
const CHANGE = [/^(?:change|edit|update) step (\d{1,2})(?:\s*(?::|,|to|so that)\s*|\s+)(\S[\s\S]*)$/i, /^(?:غيّر|غير|عدّل|عدل) الخطوة (?:رقم )?(\d{1,2})(?:\s*(?::|،|إلى|الى|لتكون|بحيث)\s*|\s+)(\S[\s\S]*)$/]

const latin = (s: string): string => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))

/** What the sentence asks of a plan, or null when it is anything else. */
export function controlOf(raw: string): Control | null {
  const text = latin(raw.trim())
  const plain = text.replace(/[.!?؟\s]+$/, "")
  if (STOP.some((r) => r.test(plain))) return { kind: "stop" }
  if (STATUS.some((r) => r.test(plain))) return { kind: "status" }
  for (const r of CHANGE) {
    const m = r.exec(text)
    if (m) return { kind: "change", n: Number(m[1]), text: m[2]!.trim() }
  }
  return null
}

/** The plan the words are about: the one that runs, else the newest this app ran. A stop is only for one that runs. */
export function aboutRun(runs: readonly PlanRun[], c: Control): PlanRun | null {
  return runs.find((r) => r.state === "running") ?? (c.kind === "stop" ? null : (runs.at(-1) ?? null))
}

type Pair = { en: string; ar: string }
const pick = (c: Pair, isAr: boolean): string => (isAr ? c.ar : c.en)

/** "kun#9: running step 2 (Write the script) and step 3 (…)." */
export function statusLine(run: PlanRun, isAr: boolean): string {
  const line = runLine(run, isAr)
  const steps = run.steps.map((s) => `${isAr ? "الخطوة" : "step"} ${s.n} (${s.title})`).join(isAr ? " و" : " and ")
  const tail = run.state === "running" ? (steps ? ` ${steps}.` : "") : line.detail ? ` ${line.detail}` : ""
  return `${isAr ? `⁨${run.parent}⁩` : run.parent}: ${line.text}${tail}`
}

/** What became of a change, in words. */
export function changeLine(n: number, r: StepChange, isAr: boolean): string {
  const c = r.ok ? runCopy.changed : (runCopy.unchanged[(r.reason ?? "github") as keyof typeof runCopy.unchanged] ?? runCopy.unchanged.github)
  return pick(c, isAr).replace("{n}", String(n))
}
