// chat — the maker's mark for a target or a model, from /public/logos. Pure (node --test src/components/chat/target.test.ts).
// docs/models.ts keeps its own maps for the guide; this is the chat's one map (the menus, the picker, "Send to").
import { KUN, type Target } from "./target-pure.ts"

const logo = (f: string) => `/logos/${f}`

const LANE_LOGO: Record<string, string> = {
  kun: logo("claude-code.svg"), // the app draws Kun with no mark of its own: it is Claude Code underneath
  "agent:claude": logo("claude-code.svg"),
  "agent:codex": logo("openai.svg"),
  "agent:agy": logo("antigravity.svg"),
  "agent:opencode": logo("opencode.svg"),
  "agent:hermes": logo("hermes.png"),
  "seat:chatgpt": logo("openai.svg"),
  "seat:claude": logo("claude.svg"),
  "seat:deepseek": logo("deepseek.svg"),
  "seat:gemini": logo("gemini.svg"),
  "seat:glm": logo("glm.svg"),
  "seat:grok": logo("grok.png"),
  "seat:perplexity": logo("perplexity.svg"),
}

/** The maker a model id names, in the order a gateway id reads ("anthropic/claude-opus", "openai/gpt-5"). First match wins. */
const MAKERS: [RegExp, string][] = [
  [/claude|anthropic|\b(opus|sonnet|haiku)\b/i, logo("claude.svg")],
  [/openai|\bgpt|\bo[1-9]\b|codex/i, logo("openai.svg")],
  [/gemini|google|gemma/i, logo("gemini.svg")],
  [/deepseek/i, logo("deepseek.svg")],
  [/\bglm|zhipu|z-ai/i, logo("glm.svg")],
  [/grok|x-ai|xai/i, logo("grok.png")],
  [/minimax/i, logo("minimax.svg")],
  [/nvidia|nemotron/i, logo("nvidia.svg")],
  [/perplexity|sonar/i, logo("perplexity.svg")],
]

/** The mark of the lab that made a model, by its id; null when none is known. */
export const makerLogo = (model: string | null | undefined): string | null => MAKERS.find(([re]) => re.test(model ?? ""))?.[1] ?? null

/**
 * The mark for a target; with a `model`, the model's maker where the lane is a gateway (opencode), and Claude's own for Kun's
 * models. Any other lane keeps its own mark. Null when there is none (a seat with no logo): no icon is drawn.
 */
export function logoOf(target: Target, model?: string | null): string | null {
  if (model) {
    if (target === KUN || target === "agent:claude") return logo("claude.svg")
    if (target === "agent:opencode") return makerLogo(model) ?? LANE_LOGO[target] ?? null
  }
  return LANE_LOGO[target] ?? null
}
