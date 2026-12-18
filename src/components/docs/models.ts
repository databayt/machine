// docs/models — every model that can touch a message, as the guide shows it: its name, when it works, its logo and what it is set to now.
// Pure (node --test src/components/docs/models.test.ts): the live values come in as `Live` (use-models.ts), the controls that change them are
// the app's own (model-panel.tsx).
import { AGENTS, KUN, type Pick, type Target } from "../chat/target-pure.ts"
import type { LaneModel } from "../settings/lane-models.ts"
import type { FallbackPolicy, FrontMode, ModelPolicy } from "../settings/types.ts"
import type { Text } from "./config.ts"

/** What the app is set to now. The defaults are the app's own, for a browser and until the settings are read. */
export interface Live {
  front: FrontMode
  policy: ModelPolicy
  fallback: FallbackPolicy
  target: Target
  pick: Pick | null
  aloud: boolean
  /** The 2B (MiniCPM5) is installed and fit on this computer (front/choice.ts `localState`): Haiku then has it behind it. */
  local: boolean
  /** The model and effort saved per intent lane (Settings → Model). */
  lanes: Record<string, LaneModel>
}
export const DEFAULTS: Live = { front: "haiku", policy: "auto", fallback: "auto", target: KUN, pick: null, aloud: false, local: false, lanes: {} }

/** The control that changes it; a model without one is fixed by the app. */
export type Control = "front" | "target" | "policy" | "fallback" | "aloud"
export type ModelId = "first" | "brief" | "who" | "claude" | "fallback" | "aloud" | "refine" | "hear" | "clean"

export interface Model {
  name: Text
  /** When it works, in one line. */
  when: Text
  control?: Control
  now: (l: Live) => { text: Text; logos: string[] }
}

const same = (s: string): Text => ({ en: s, ar: s })
const logo = (f: string) => `/logos/${f}`
const CLAUDE = logo("claude.svg")
const BMB = logo("openbmb.png")
const AGENT_LOGO: Record<string, string> = { claude: logo("claude-code.svg"), codex: logo("openai.svg"), agy: logo("antigravity.svg"), opencode: logo("opencode.svg"), hermes: logo("hermes.png") }
const SEAT_LOGO: Record<string, string> = { chatgpt: logo("openai.svg"), claude: CLAUDE, deepseek: logo("deepseek.svg"), gemini: logo("gemini.svg"), glm: logo("glm.svg"), grok: logo("grok.png"), perplexity: logo("perplexity.svg") }

function who(l: Live): { text: Text; logos: string[] } {
  if (l.target.startsWith("agent:")) {
    const d = l.target.slice(6)
    return { text: same(AGENTS.find((a) => a.driver === d)?.name ?? d), logos: AGENT_LOGO[d] ? [AGENT_LOGO[d]] : [] }
  }
  if (l.target.startsWith("seat:")) {
    const id = l.target.slice(5)
    return { text: same(id.charAt(0).toUpperCase() + id.slice(1)), logos: SEAT_LOGO[id] ? [SEAT_LOGO[id]] : [] }
  }
  return { text: { en: "Kun, on Claude Code", ar: "كُن، على Claude Code" }, logos: [AGENT_LOGO.claude] }
}

export const MODELS: Record<ModelId, Model> = {
  first: {
    name: { en: "First layer", ar: "الطبقة الأولى" },
    when: { en: "Reads what the gate left open.", ar: "تقرأ ما تركته البوابة مفتوحاً." },
    control: "front",
    now: ({ front, local }) =>
      front === "off"
        ? { text: { en: "Off", ar: "متوقفة" }, logos: [] }
        : front === "local"
          ? { text: same("MiniCPM5 2B"), logos: [BMB] }
          : front === "both"
            ? { text: { en: "MiniCPM5 2B, then Haiku 5.5", ar: "MiniCPM5 2B ثم Haiku 5.5" }, logos: [BMB, CLAUDE] }
            : local
              ? { text: { en: "Haiku 5.5, then MiniCPM5 2B", ar: "Haiku 5.5 ثم MiniCPM5 2B" }, logos: [CLAUDE, BMB] }
              : { text: same("Haiku 5.5"), logos: [CLAUDE] },
  },
  brief: {
    name: { en: "The brief", ar: "الموجز" },
    when: { en: "Makes few or unclear words into a clear task.", ar: "يجعل الكلمات القليلة أو الغامضة مهمة واضحة." },
    control: "front",
    // Only Haiku writes a brief; without it the refine (Sonnet) does the work.
    now: ({ front }) => ({ text: same(front === "haiku" || front === "both" ? "Haiku 5.5" : "Sonnet 5.5"), logos: [CLAUDE] }),
  },
  who: {
    name: { en: "Who answers", ar: "من يجيب" },
    when: { en: "Runs your message.", ar: "ينفّذ رسالتك." },
    control: "target",
    now: who,
  },
  claude: {
    name: { en: "Claude's model", ar: "نموذج Claude" },
    when: { en: "Plans, works and writes the answer.", ar: "يخطط ويعمل ويكتب الإجابة." },
    control: "policy",
    now: (l) => {
      // What /model fixed for the one who answers wins over the policy.
      if (l.pick?.model && (l.target === KUN || l.target === "agent:claude")) return { text: same(l.pick.label || l.pick.model), logos: [CLAUDE] }
      return { text: l.policy === "opus" ? same("Opus 5.5") : l.policy === "sonnet" ? same("Sonnet 5.5") : { en: "Opus 5.5 or Sonnet 5.5", ar: "Opus 5.5 أو Sonnet 5.5" }, logos: [CLAUDE] }
    },
  },
  fallback: {
    name: { en: "When Claude is unavailable", ar: "حين لا يتوفر Claude" },
    when: { en: "Keeps the work going.", ar: "يُبقي العمل جارياً." },
    control: "fallback",
    now: ({ fallback }) =>
      fallback === "off"
        ? { text: { en: "Off: it stops", ar: "إيقاف: يتوقف" }, logos: [] }
        : { text: fallback === "ask" ? { en: "Asks you first", ar: "يسألك أولاً" } : { en: "Moves on by itself", ar: "ينتقل وحده" }, logos: [logo("nvidia.svg"), logo("openrouter.svg"), logo("omniroute.svg")] },
  },
  aloud: {
    name: { en: "Spoken answers", ar: "الإجابات المنطوقة" },
    when: { en: "Your computer's own voice.", ar: "صوت حاسوبك نفسه." },
    control: "aloud",
    now: ({ aloud }) => ({ text: aloud ? { en: "Every answer, in full", ar: "كل إجابة كاملة" } : { en: "A summary, when you spoke", ar: "ملخص، حين تتكلم" }, logos: [] }),
  },
  refine: {
    name: { en: "Refine", ar: "إعادة الصياغة" },
    when: { en: "Rewrites your text when you ask for it.", ar: "تعيد كتابة نصك حين تطلب ذلك." },
    now: () => ({ text: same("Sonnet 5.5"), logos: [CLAUDE] }),
  },
  hear: {
    name: { en: "Speech to text", ar: "الكلام إلى نص" },
    when: { en: "Hears you, on this computer.", ar: "يسمعك، على هذا الجهاز." },
    now: () => ({ text: same("Whisper"), logos: [logo("openai.svg")] }),
  },
  clean: {
    name: { en: "Dictation cleanup", ar: "تصحيح الإملاء" },
    when: { en: "Fixes what was heard wrong.", ar: "يصحح ما سُمع خطأً." },
    now: () => ({ text: same("Haiku 5.5"), logos: [CLAUDE] }),
  },
}
