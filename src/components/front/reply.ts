// front — the reply from the Rust command, checked once more before the page acts on it. Pure (node --test src/components/front/flow.test.ts).
import type { FrontReply } from "./types.ts"

export const fail = (reason: string): FrontReply => ({ ok: false, reason, ms: 0 })

/** The reply as the page may rely on it: an unexpected shape is a failure, never a half-answer. */
export function sane(v: unknown): FrontReply {
  const r = v as Partial<Record<string, unknown>> | null
  const ms = typeof r?.ms === "number" && Number.isFinite(r.ms) ? Math.max(0, Math.round(r.ms)) : 0
  if (!r || typeof r !== "object" || typeof r.ok !== "boolean") return fail("bad_reply")
  if (!r.ok) return { ok: false, reason: typeof r.reason === "string" && r.reason ? r.reason : "bad_reply", ms }
  if (r.op === "decide" && r.decision && typeof r.decision === "object") return { ok: true, op: "decide", decision: r.decision as never, ms }
  if (r.op === "split" && Array.isArray(r.steps)) return { ok: true, op: "split", steps: r.steps as never, ms }
  if (r.op === "brief" && r.brief && typeof r.brief === "object") return { ok: true, op: "brief", brief: r.brief as never, ms }
  if (r.op === "intent" && typeof r.intent === "string") return { ok: true, op: "intent", intent: r.intent, ms }
  return fail("bad_reply")
}

