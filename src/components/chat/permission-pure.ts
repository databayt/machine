// chat — how much a run may do without asking: what shift+tab cycles, as Claude Code has it, and what a message that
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

/** What shift+tab stops at: the five modes, a free model, and a long run. */
export type Stop = Mode | "free" | "long"

/** The round, as it goes on from bypass. */
export const STOPS: readonly Stop[] = ["bypass", "free", "long", "manual", "acceptedits", "plan", "auto"]

/** What this chat may stop at: bypass (not a profile that only reads code), a free model, a long run. */
export interface Offer {
  bypass: boolean
  free: boolean
  long: boolean
}

/** Where a chat stands: a long run and a free model stand over the mode under them. */
export const stopOf = (mode: Mode, free: boolean, long: boolean): Stop => (long ? "long" : free ? "free" : mode)

/** The mode a chat starts in. Rust runs a read-only profile's bypass as auto, so the line says auto. */
export const startMode = (settings: unknown, bypass: boolean): Mode => {
  const m = isMode(settings) ? settings : "bypass"
  return m === "bypass" && !bypass ? "auto" : m
}

/** The next stop. One that is no longer offered (a client record came in) goes on to the next that is. */
export function nextStop(now: Stop, offer: Offer): Stop {
  const at = STOPS.indexOf(now)
  for (let i = 1; i <= STOPS.length; i++) {
    const s = STOPS[(at + i) % STOPS.length]!
    if (!(s in offer) || offer[s as keyof Offer]) return s
  }
  return now
}

/** The line beside the selects, as Claude Code words it. */
export const STOP_LINE: Record<Stop, Copy> = {
  bypass: { en: "bypass permissions on", ar: "التنفيذ بلا أسئلة مفعّل" },
  free: { en: "free models on", ar: "النماذج المجانية مفعّلة" },
  long: { en: "long run on", ar: "التشغيل الطويل مفعّل" },
  manual: { en: "ask first on", ar: "السؤال أولًا مفعّل" },
  acceptedits: { en: "accept edits on", ar: "قبول التعديلات مفعّل" },
  plan: { en: "plan mode on", ar: "وضع الخطة مفعّل" },
  auto: { en: "auto mode on", ar: "الوضع التلقائي مفعّل" },
}

export const STOP_NOTE: Record<Stop, Copy> = {
  ...MODE_NOTE,
  free: { en: "Runs on a free model. A free provider can read what it gets.", ar: "يعمل على نموذج مجاني. ويستطيع المزوّد المجاني قراءة ما يصله." },
  long: { en: "Your next message becomes a goal this computer works on alone, after it asks you.", ar: "تصبح رسالتك التالية هدفًا يعمل عليه هذا الحاسوب وحده، بعد أن يسألك." },
}

export const STOP_HINT: Copy = { en: "(shift+tab to cycle)", ar: "(shift+tab للتبديل)" }

/** Whether a message opens with a `/skill` (or a command of Claude Code's own). It goes to Claude exactly as typed. The same rule as `opens_with_slash` in prompt.rs; a path is not one. */
export const opensWithSlash = (text: string): boolean => /^\/[a-z][\w:-]*(\s|$)/i.test(text.trimStart())
