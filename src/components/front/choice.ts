// front — who reads the first message, from the person's choice. Pure (node --test src/components/front/choice.test.ts).
//
//   haiku  Claude Haiku on kun's server, as it has been since 213c59a. When Haiku is NOT CONNECTED (`NOT_CONNECTED`: offline, no
//          token, the team cap, the key, the server) and the 2B is installed and fit here, the 2B decides that message instead
//          (`haikuFirst`). Any other failure (a timeout, a bad reply, a secret) stays a failure: nobody waits twice. The 2B only
//          decides, never reads a message with several jobs, and writes no brief. After such a failure Haiku is skipped for 60 s.
//   local  the 2B on this computer alone. It only decides: it writes no brief (its thinking budget was never measured), so a
//          loose text gets the 2B's decision and then today's refine. The message never goes to Haiku: not the decision, not the
//          split (the Rust side refuses Haiku under this setting too). A message that looks like several jobs is not shown to the
//          2B at all: it goes on to today's path. A 2B that cannot be used says why, and the choice stays the person's.
//   both   the 2B first. Haiku is asked when the 2B is unsure, fails or times out, or when the message looks like several
//          jobs. Whoever decided, a loose text's brief comes from Haiku, after the decision and only when the message runs on
//          (`delegate` or `unsure`), so a greeting the 2B answers makes no Haiku call at all. A 2B that cannot be used here makes "both" behave as Haiku.
//   off    nobody: every message goes straight on.
//
// The 2B is slow and has one slot, so `local` and `both` are `serial`: the flow asks the decision first and the brief (Haiku's,
// under "both" only) after it, and only when the message runs on. `haikuFirst` is not: decide and brief stay parallel, as for Haiku alone.
import type { FrontMode } from "../settings/types.ts"
import type { FrontAsk, FrontReply, FrontSource } from "./types.ts"

/** Whether the 2B can be used on this computer now, and if not, why (`not_installed`, `too_slow`). */
export type LocalState = { usable: true } | { usable: false; why: string }

const tag = (r: FrontReply, source: string): FrontReply => ({ ...r, source })
const fail = (reason: string, source: string): FrontReply => ({ ok: false, reason, ms: 0, source })

/** The 2B alone: never Haiku, and never asked about a message that looks like several jobs. */
export function localOnly(local: FrontSource): FrontSource {
  return {
    name: "local",
    serial: true,
    noBrief: true,
    async call(ask: FrontAsk): Promise<FrontReply> {
      if (ask.op !== "decide") return fail("no_brief", "local")
      if (ask.several) return fail("several", "local")
      return tag(await local.call(ask), "local")
    },
  }
}

/** "This computer" when the 2B cannot be used: every call says why, and nothing is sent anywhere else. */
export function unavailable(why: string): FrontSource {
  return { name: "local", serial: true, noBrief: true, call: async () => fail(why, "local") }
}

/**
 * The 2B first, Haiku after it. The 2B only decides; every brief is Haiku's. The 2B's wait is added to Haiku's when both ran.
 */
export function both(haiku: FrontSource, local: FrontSource): FrontSource {
  return {
    name: "local",
    serial: true,
    async call(ask: FrontAsk): Promise<FrontReply> {
      if (ask.op !== "decide") return tag(await haiku.call(ask), "haiku")
      if (ask.several) return tag(await haiku.call(ask), "haiku")
      const first = await local.call(ask)
      if (first.ok && first.op === "decide" && first.decision.kind !== "unsure") return tag(first, "local")
      const second = await haiku.call(ask)
      return { ...tag(second, "haiku"), ms: second.ms + first.ms }
    },
  }
}

/** The reasons that mean Haiku is not connected (the app's own, and the server's that name the key, the cap or the model). Rust's `front::read` emits them. */
export const NOT_CONNECTED: ReadonlySet<string> = new Set(["offline", "no_token", "status", "off", "capped", "daily", "billing", "ledger", "model_error"])

/** How long Haiku is left alone after it was not connected. */
export const SKIP_MS = 60_000

/** A small breaker: remembers why Haiku was not connected for `SKIP_MS`. The clock is injected so tests need no waiting. */
export interface Skip {
  /** The remembered reason while the window is open, else null. */
  active(): string | null
  trip(reason: string): void
}

export function makeSkip(now: () => number = Date.now, ms: number = SKIP_MS): Skip {
  let until = 0
  let why = ""
  return {
    active: () => (now() < until ? why : null),
    trip(reason) {
      // A second failure inside the window (decide and brief run together) neither extends it nor changes its reason.
      if (now() < until) return
      until = now() + ms
      why = reason
    },
  }
}

/** The live breaker: `currentFront` runs per send, so this one outlives them. */
const liveSkip = makeSkip()

/**
 * Haiku first. Only a "not connected" failure of a decision goes to the 2B (never a message with several jobs); the reply is
 * tagged `local` and carries both waits. If the 2B fails too, Haiku's own reason is returned. The brief and the split are
 * Haiku's alone. Not serial: decide and brief run side by side, as they do for Haiku alone.
 */
export function haikuFirst(haiku: FrontSource, local: FrontSource, skip: Skip = liveSkip): FrontSource {
  return {
    name: "haiku",
    async call(ask: FrontAsk): Promise<FrontReply> {
      const remembered = skip.active()
      let first: FrontReply
      if (remembered !== null) first = fail(remembered, "haiku")
      else {
        first = tag(await haiku.call(ask), "haiku")
        if (!first.ok && NOT_CONNECTED.has(first.reason)) skip.trip(first.reason)
      }
      if (first.ok || !NOT_CONNECTED.has(first.reason) || ask.op !== "decide" || ask.several) return first
      const second = await local.call(ask)
      if (!second.ok) return { ...first, ms: first.ms + second.ms }
      return { ...tag(second, "local"), ms: first.ms + second.ms }
    },
  }
}

/** The source for this send, from the setting. Null: nobody reads it. */
export function chooseSource(mode: FrontMode | null | undefined, haiku: FrontSource, local: FrontSource, state: LocalState, skip?: Skip): FrontSource | null {
  switch (mode ?? "haiku") {
    case "off":
      return null
    case "local":
      return state.usable ? localOnly(local) : unavailable(state.why)
    case "both":
      return state.usable ? both(haiku, local) : haiku
    default:
      return state.usable ? haikuFirst(haiku, local, skip) : haiku
  }
}

/** What the Settings row says about the 2B. */
export type LocalShown = "none" | "downloading" | "paused" | "preparing" | "ready" | "slow" | "failed" | "unsupported"

/** The 2B's state from the app's status (`local_status`). `ready` is the only usable one. */
export function localState(status: { state: LocalShown } | null | undefined): LocalState {
  const s = status?.state
  if (s === "ready") return { usable: true }
  return { usable: false, why: s === "slow" ? "too_slow" : "not_installed" }
}
