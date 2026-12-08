// docs/discuss-pure — the first message of a chat that discusses one step of the Chat flow. Pure (node --test src/components/docs/discuss-pure.test.ts).
// It names the step and where it sits, its approach and its code, the settings as they are now, the repo, and that this is a discussion:
// plan, change nothing yet. Starting the chat is not here (chat/handoff.ts).
import type { Settings } from "../settings/types.ts"
import type { FlowStep, Text } from "./config.ts"
import type { StepDetail } from "./stations/chat-detail.ts"

/** The settings a discussion names: who reads first, the model policy, the fallback and the three switches. */
export type DiscussSettings = Pick<Settings, "front" | "model_policy" | "fallback" | "aware" | "askFirst" | "autoStart">

/** The repo this flow lives in. */
export const DISCUSS_REPO = "machine"

const onOff = (b: boolean) => (b ? "on" : "off")

/** What the line is: the person's own words, trimmed and kept to a sane length. */
export const MAX_TEXT = 2000

/**
 * The prompt of the chat. `part` is the name of the part the card is in ("7. Understand"); `text` is what the person wrote, which may be
 * empty (then the chat is asked to open the discussion on this step).
 */
export function discussPrompt(step: FlowStep, part: Text, detail: StepDetail, settings: DiscussSettings, text: string): string {
  const code = [...(step.code && !/^[\w.-]+#\d+$/.test(step.code) ? [step.code] : []), ...(detail.refs?.code ?? [])]
  const issues = [...(step.code && /^[\w.-]+#\d+$/.test(step.code) ? [step.code] : []), ...(detail.refs?.issues ?? [])]
  const lines = [
    `This is a discussion. Plan only: change nothing yet, make no commit, and do not start the work. Repo: ${DISCUSS_REPO}.`,
    "",
    `Step: "${step.text.en}" (${step.kind === "ask" ? "a question of the flow" : "a card of the flow"}), in part "${part.en}" of the Chat flow (docs/stations/chat-chart.ts).`,
    "",
    "Approach:",
    ...(step.note ? [`- What you see: ${step.note.en}`] : []),
    ...(detail.does ? [`- What it decides: ${detail.does.en}`] : []),
    `- Why this way: ${detail.why.en}`,
    `- When it fails: ${detail.fails.en}`,
    "",
    "Code:",
    ...(code.length ? code.map((c) => `- ${c}`) : ["- (none cited)"]),
    ...(issues.length ? ["", "Issues and decisions:", ...issues.map((c) => `- ${c}`)] : []),
    "",
    "Settings now:",
    `- First layer: ${settings.front}`,
    `- Claude's model: ${settings.model_policy}`,
    `- When Claude is unavailable: ${settings.fallback}`,
    `- Company context in a new chat: ${onOff(settings.aware)}`,
    `- Ask what is missing before a run: ${onOff(settings.askFirst)}`,
    `- Start by itself when it has everything: ${onOff(settings.askFirst && settings.autoStart)}`,
    "",
    "What I want to discuss:",
    text.trim().slice(0, MAX_TEXT) || "(nothing yet: open the discussion on this step and ask me what I want to change)",
  ]
  return lines.join("\n")
}
