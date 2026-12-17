// chat — how much a run may do without asking: the five modes shift+tab cycles, as Claude Code has them, and what a message that
// opens with a slash is. Pure (node --test src/components/chat/permission.test.ts). The rules themselves are Rust's (chat/setup.rs).
import type { Copy } from "./config.ts"

export type Mode = "manual" | "acceptedits" | "plan" | "auto" | "bypass"

export const MODES: readonly Mode[] = ["manual", "acceptedits", "plan", "auto", "bypass"]

export const MODE_NAME: Record<Mode, Copy> = {
  manual: { en: "Ask first", ar: "اسأل أولًا" },
  acceptedits: { en: "Accept edits", ar: "قبول التعديلات" },
  plan: { en: "Plan", ar: "خطة" },
  auto: { en: "Auto", ar: "تلقائي" },
  bypass: { en: "Bypass", ar: "بلا أسئلة" },
}

export const MODE_NOTE: Record<Mode, Copy> = {
  manual: { en: "Asks you before each step that changes something.", ar: "يسألك قبل كل خطوة تغيّر شيئًا." },
  acceptedits: { en: "Edits files by itself and asks about the rest.", ar: "يعدّل الملفات وحده ويسألك عن الباقي." },
  plan: { en: "Reads and plans, and changes nothing.", ar: "يقرأ ويخطّط ولا يغيّر شيئًا." },
  auto: { en: "Claude decides what is safe and blocks the rest.", ar: "يقرّر Claude ما هو آمن ويمنع الباقي." },
  bypass: { en: "Does every step without asking. Deny rules still hold.", ar: "ينفّذ كل خطوة دون سؤال، وتبقى قواعد المنع سارية." },
}

export const isMode = (m: unknown): m is Mode => MODES.includes(m as Mode)

/** The next mode shift+tab goes to. A profile that only reads code is not offered bypass. */
export function nextMode(now: Mode, bypass: boolean): Mode {
  const offered = MODES.filter((m) => bypass || m !== "bypass")
  return offered[(offered.indexOf(now) + 1) % offered.length]!
}

/** The line above the box after a switch. */
export const modeLine = (m: Mode, isAr: boolean): string => (isAr ? `${MODE_NAME[m].ar}: ${MODE_NOTE[m].ar} (shift+tab للتبديل)` : `${MODE_NAME[m].en}: ${MODE_NOTE[m].en} (shift+tab to switch)`)

/** Whether a message opens with a `/skill` (or a command of Claude Code's own). It goes to Claude exactly as typed. The same rule as `opens_with_slash` in prompt.rs; a path is not one. */
export const opensWithSlash = (text: string): boolean => /^\/[a-z][\w:-]*(\s|$)/i.test(text.trimStart())
