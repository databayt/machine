// chat — one turn of the transcript. Pure types: no React, no IPC.
import type { AskQuestion } from "./ask-pure.ts"
import type { DoorState } from "../front/door-pure.ts"
import type { Blocked } from "./blocked-pure.ts"
import type { PlanView, SpecView } from "./block-pure.ts"
import type { Remember } from "./remember-pure.ts"
import type { DoAction } from "./types.ts"
import type { StageView } from "./stage-pure.ts"
import type { LimitHit } from "./limit-pure.ts"
import type { Part } from "./parts-pure.ts"
import type { RunTrace } from "./trace-pure.ts"

/** One answered question, as the `⎿` block lists it. */
export interface AnswerLine {
  header: string
  question: string
  answer: string
}

export interface Message {
  role: "user" | "assistant"
  text: string
  /** The turn in the order it happened, text and tool calls: what is drawn. `text` and `tools` are the same turn read flat. */
  parts?: readonly Part[]
  /** Finished tool steps, in order. */
  tools: string[]
  /** The tool running now. */
  live: string | null
  streaming?: boolean
  error?: string
  /** The run failed on a sign-in, a limit or a restriction: "Use Kun" is offered beside Retry. */
  failKind?: "login" | "limit" | "restricted" | "private"
  /** The message could not run at all: what is missing, drawn as a card where the questions go. */
  blocked?: Blocked
  /** The run ended on a usage limit: when it lifts (ms; null when the words name no time). The turn offers "Resume at reset". */
  limit?: LimitHit
  /** The route the turn ran on (null: none was named). */
  route?: string | null
  /** The turn ran in plan mode: it ends with Accept. */
  plan?: boolean
  /** The `record` of the formula that opened the plan (`issue` or `none`). */
  record?: string | null
  /** The turn ended with a `kun-questions` block: the wizard renders under its prose while it is the latest turn. */
  asked?: AskQuestion[] | null
  /** A user turn that carries the wizard's answers: shown as the compact `⎿` block, not a bubble. */
  answers?: AnswerLine[]
  /** A user turn that declined the questions: shown as a quiet line. */
  declined?: boolean
  /** A user turn whose `text` is the full prompt but which is DRAWN as this one sentence (a request composed in the panel). */
  card?: { sentence: string }
  /** On the assistant turn: the formula the run came from. */
  formula?: string | null
  /** The turn ended with a `kun-plan` block: drawn as the plan card, saved to a file at Accept. */
  planBlock?: PlanView | null
  /** The turn ended with a `kun-spec` block: drawn as a spec summary with Lock. */
  spec?: SpecView | null
  /** The turn ended with a `kun-remember` block: drawn as a card the person may propose to the company brain. */
  remember?: Remember | null
  /** A setup reply ended with action markers: the ones on the allowlist, drawn as rows to tap. Nothing runs without a tap. */
  doActions?: DoAction[]
  /** The finished reply as it came, markers included, until Rust has checked them (then `doActions`). */
  doRaw?: string
  /** A turn written locally, no model: one stage of a film. */
  stage?: StageView | null
  /** A line said in voice mode (machine#232): which conversation, and its turn and speaker in it. */
  voice?: { talk: string; key: string; /** The agent has been told it. */ told?: boolean }
  /** Never retried, no turn actions. */
  local?: boolean
  /** On the assistant turn: how the run went (gate, route, model, tools, fallbacks, cost), folded closed under it. In memory only: the app keeps no transcript to save it in. */
  trace?: RunTrace
  /**
   * The front layer answered this turn (`answer`) or opened the split card in its place (`split`; closing the card
   * takes both turns away and returns the words to the box), so no agent ran and no session began: what the person types next is a new chat's first message again. Set on both
   * the person's turn and the reply.
   */
  front?: "answer" | "split"
  /** The chat door wrote this turn: the goal and facts so far, and its question (front/door-pure.ts). */
  door?: DoorState
  /** A chat command (`/model`, `/status`…) or its reply: written locally, no model ran, so it never makes the next message less than the first. Always with `local` and `front`. */
  command?: boolean
  /** On a user turn: what the agent is asked, when the bubble says less (the joining of several answers). A retry asks it again. */
  askAs?: string
  /** On a user turn: the folders it tagged or attached (absolute). Kept so a retry or an edited resend opens them again. */
  dirs?: string[]
  /** On a user turn: the chat was private when it was sent (a CRM record is in it). A retry keeps it. */
  private?: boolean
  /** On a user turn sent to a web seat with a local path in it: the seat sees the path's name only, and a line says so. */
  seatPath?: boolean
  /** Picture files this turn carries (a `/image` result, a bus result): drawn under the text, through `bus_picture`. */
  files?: string[]
  /** On an answer from a chat seat: it ends with a prompt to build, so "Build with Claude Code" is offered under it. */
  build?: boolean
  /** The run that wrote this turn, once it is over: its ending card asks Rust what the run did (`ending/`). */
  job?: string
  /** A result an app, plugin or tool sent back into the chat (`kun:chat-result`): who sent it and its title. */
  result?: { source: string; title: string }
}
