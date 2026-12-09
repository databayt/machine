// terminal — the launcher cards: their order, and each product's mark (the agents and the Brainstorm seats).

/** The launchers as cards, in this order; the logo is each product's original mark. */
export const CARD_ORDER = ["c", "x", "a", "o", "h", "f"]
const LOGOS: Record<string, string> = {
  c: "/logos/claude-code.svg",
  x: "/logos/openai.svg", // Codex — OpenAI's own mark (no separate Codex logo in public/logos)
  a: "/logos/antigravity.svg",
  o: "/logos/opencode.svg",
  h: "/logos/hermes.png",
  f: "/logos/claude-code.svg",
}
export const logoOf = (lane: string): string | undefined => LOGOS[lane]

/** The Brainstorm seats' marks (the chat sites that open inside Kun), by seat id. */
export const SEAT_LOGOS: Record<string, string> = {
  claude: "/logos/claude.svg",
  chatgpt: "/logos/openai.svg",
  deepseek: "/logos/deepseek.svg",
  glm: "/logos/glm.svg",
  gemini: "/logos/gemini.svg",
  grok: "/logos/grok.png",
  perplexity: "/logos/perplexity.svg",
  nanobanana: "/logos/gemini.svg", // Nano Banana is Gemini's image model
  veo: "/logos/veo.svg", // Google's mark; Veo runs in Flow
  seedance: "/logos/seedance.svg", // ByteDance's mark; Seedance runs in Dreamina
  minimax: "/logos/minimax.svg", // Hailuo video
  pinterest: "/logos/pinterest.svg",
}
/** "chatgpt.com" from "https://chatgpt.com/". */
export const host = (url: string): string => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "")
export const NO_BLURB = { en: "", ar: "" }
