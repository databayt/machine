// The contract, part: meetings and the chat front layer. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";
import { DEPARTMENTS, type Department } from "./contract-base.ts";

// ---- meetings ------------------------------------------------------------------------------------

/** POST /api/machine/meet `{ uid }` (a calendar event's UID) — 503 `{ error: "meet_unconfigured" }` when kun has no LiveKit config. */
export interface MeetResponse {
  url: string;
  token: string;
  room: string;
  expiresAt: string;
}

// ---- chat front layer (Jibril on Haiku) ---------------------------------------------------------------
// POST /api/machine/front: one first message in, a placement, a split or a rewrite out. The server owns the
// department list, the prompts, the schemas and the model: the body carries only the words and a choice of
// job, so the route can never become an open proxy to the company key (D-20261207-chat-front-layer-haiku).
// Every expected failure answers 200 { ok: false, reason }, so the app has one fallback path.

export const FRONT_OPS = ["decide", "split", "brief", "intent", "talk"] as const;
export type FrontOp = (typeof FRONT_OPS)[number];
/** Longer text is refused, never cut. `split` is held to FRONT_SPLIT_TEXT_MAX: its prompt reads no more than that. */
export const FRONT_TEXT_MAX = 6000;
export const FRONT_SPLIT_TEXT_MAX = 4000;
/** `talk` only: the earlier turns it may carry. Three questions and their answers fit twice over. */
export const FRONT_TURNS_MAX = 12;
export const FRONT_TURN_TEXT_MAX = 2000;

export const frontRequestSchema = z.object({
  op: z.enum(FRONT_OPS),
  text: z
    .string()
    .min(1)
    .max(FRONT_TEXT_MAX)
    .refine((t) => t.trim().length > 0),
  dept: z.enum(DEPARTMENTS).optional(),
  /** `split` only: the repo the steps are for (default "kun"). */
  repo: z
    .string()
    .regex(/^[A-Za-z0-9._/-]{1,100}$/)
    .optional(),
  /** `talk` only: the conversation before `text`, oldest first. */
  turns: z
    .array(z.object({ who: z.enum(["person", "kun"]), text: z.string().min(1).max(FRONT_TURN_TEXT_MAX) }))
    .max(FRONT_TURNS_MAX)
    .optional(),
  /** `talk` only: how many questions the door has asked in this conversation. */
  asked: z.number().int().min(0).max(20).optional(),
});
export type FrontRequest = z.infer<typeof frontRequestSchema>;

export const FRONT_REASONS = [
  "off", // the lane is not switched on, or has no key
  "capped", // the team's month is spent (or closed by a billing error)
  "daily", // this login used its calls for the UTC day
  "secret", // the text still looks like a secret after redaction
  "too_long", // split reads at most FRONT_SPLIT_TEXT_MAX characters
  "timeout",
  "bad_reply", // not JSON, outside the schema, a refusal, cut off, or an invented number
  "model_error", // the API answered with an error, or could not be reached
  "billing", // the API says the credits or the workspace limit are gone: the month is closed
  "ledger", // the spend record could not be read or written, so no call was made
] as const;
export type FrontReason = (typeof FRONT_REASONS)[number];

export interface FrontStep {
  title: string;
  dept: Department;
  lane: "lookup" | "research" | "build" | "mechanical";
  depends_on: number[];
  acceptance: string;
  repo: string;
}
export interface FrontDecision {
  kind: "answer" | "delegate" | "split" | "unsure";
  dept: Department | null;
  route: "quick" | "do" | "plan" | null;
  reply: string;
}
export interface FrontBrief {
  task: string;
  details: string[];
  missing: string[];
}
/** `talk`: one turn of the chat door (kun#570). */
export interface FrontTalk {
  /** chat = small talk · run = send it on as it is · ask = one question · ready = enough to plan. */
  next: "chat" | "run" | "ask" | "ready";
  say: string;
  goal: string;
  /** 0 to 10. */
  sure: number;
  dept: Department | null;
  facts: string[];
  /** Empty unless `next` is ask; `options` too. */
  question: string;
  options: string[];
}
export type FrontResponse =
  | { ok: false; reason: FrontReason }
  | { ok: true; op: "decide"; decision: FrontDecision; why: string; ms: number }
  | { ok: true; op: "split"; steps: FrontStep[]; ms: number }
  | { ok: true; op: "brief"; brief: FrontBrief; ms: number }
  /** `intent`: a lane id of kun's departments/_shared/intents.json, or "unsure". */
  | { ok: true; op: "intent"; intent: string; ms: number }
  | { ok: true; op: "talk"; talk: FrontTalk; ms: number };
