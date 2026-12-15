// front — who reads the first message, from the person's choice. Pure (node --test src/components/front/choice.test.ts).
//
//   haiku  Claude Haiku on kun's server, as it has been since 213c59a. When Haiku fails in a way the 2B can cover (`FALLBACK`: not
//          connected (`NOT_CONNECTED`: offline, no token, the team cap, the key, the server), or a timeout, a bad reply, an error,
//          a cut-off answer, an unreachable server) and the 2B is installed and fit here, the 2B decides that message instead
//          (`haikuFirst`). A `secret` or a `too_long` stays a failure: the 2B is never shown those. The 2B only decides, never
//          reads a message with several jobs, and writes no brief. After a NOT_CONNECTED failure (only those) Haiku is skipped for 60 s.
//          HEDGE: when the 2B is already warm (its server is up), a plain decision starts with Haiku alone; if Haiku has not answered
//          after `HEDGE_MS` (3 s) the 2B is asked too, and the first usable decision wins. A 2B that is unsure does not win while
//          Haiku is still pending. If both fail, Haiku's reason is returned. The timer is injected so tests need no waiting.
//   local  the 2B on this computer alone. It only decides: it writes no brief (its thinking budget was never measured), so a
//          loose text gets the 2B's decision and then today's refine. The message never goes to Haiku: not the decision, not the
//          split (the Rust side refuses Haiku under this setting too). A message that looks like several jobs is not shown to the
//          2B at all: it goes on to today's path. A 2B that cannot be used says why, and the choice stays the person's.
//   both   the 2B first. Haiku is asked when the 2B is unsure, fails or times out, or when the message looks like several
//          jobs. Whoever decided, a loose text's brief comes from Haiku, after the decision and only when the message runs on
//          (`delegate` or `unsure`), so a greeting the 2B answers costs no Haiku decision or brief (its intent lane, below, may still be asked). A 2B that cannot be used here makes "both" behave as Haiku.
//   off    nobody: every message goes straight on.
//
// The intent lane (op `intent`, asked when the gate's words leave it unsure) is Haiku's alone, under `haiku` and `both`: beside
// the decision; it respects the breaker but never trips it, and never the 2B. `local` and `off` never ask it.
//
// The 2B is slow and has one slot, so `local` and `both` are `serial`: the flow asks the decision first and the brief (Haiku's,
// under "both" only) after it, and only when the message runs on. `haikuFirst` is not: decide and brief stay parallel, as for Haiku alone.
import type { FrontMode } from "../settings/types.ts"
import type { FrontAsk, FrontReply, FrontSource } from "./types.ts"

/** Whether the 2B can be used on this computer now, and if not, why (`not_installed`, `too_slow`). */
export type LocalState = { usable: true; /** The 2B's server is already up here, so a second ask costs no start-up. */ warm: boolean } | { usable: false; why: string }

const tag = (r: FrontReply, source: string): FrontReply => ({ ...r, source })
const fail = (reason: string, source: string): FrontReply => ({ ok: false, reason, ms: 0, source })

/** The 2B alone: never Haiku, and never asked about a message that looks like several jobs. */
export function localOnly(local: FrontSource): FrontSource {
  return {
    name: "local",
    serial: true,
    noBrief: true,
    noIntent: true,
    async call(ask: FrontAsk): Promise<FrontReply> {
      if (ask.op !== "decide") return fail("no_brief", "local")
      if (ask.several) return fail("several", "local")
      return tag(await local.call(ask), "local")
    },
  }
}

/** "This computer" when the 2B cannot be used: every call says why, and nothing is sent anywhere else. */
export function unavailable(why: string): FrontSource {
  return { name: "local", serial: true, noBrief: true, noIntent: true, call: async () => fail(why, "local") }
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

/** What Haiku's failure may hand to the 2B: not connected, plus the failures of a connected Haiku that did not deliver. `secret` and `too_long` are not here. */
export const FALLBACK: ReadonlySet<string> = new Set([...NOT_CONNECTED, "timeout", "bad_reply", "error", "cut_off", "unreachable"])

/** How long Haiku has to answer before a warm 2B is asked too. */
export const HEDGE_MS = 3000

/** Starts a timer and returns its cancel. Injected so tests need no waiting. */
export type Timer = (fn: () => void, ms: number) => () => void
const realTimer: Timer = (fn, ms) => {
  const id = setTimeout(fn, ms)
  return () => clearTimeout(id)
}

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

export interface HaikuFirstOpts {
  /** The 2B's server is up: hedge a plain decision. */
  warm?: boolean
  timer?: Timer
  now?: () => number
}

/**
 * Haiku first. A failure of a decision that is in `FALLBACK` goes to the 2B (never a message with several jobs); the reply is
 * tagged `local` and carries both waits. If the 2B fails too, Haiku's own reason is returned. The brief and the split are
 * Haiku's alone. Not serial: decide and brief run side by side, as they do for Haiku alone. With a warm 2B a plain decision is hedged.
 */
export function haikuFirst(haiku: FrontSource, local: FrontSource, skip: Skip = liveSkip, opts: HaikuFirstOpts = {}): FrontSource {
  const timer = opts.timer ?? realTimer
  const now = opts.now ?? Date.now
  /** Haiku, with the breaker kept: only a NOT_CONNECTED failure of the decision or the brief trips it, never the lane's. */
  const askHaiku = async (ask: FrontAsk): Promise<FrontReply> => {
    const r = tag(await haiku.call(ask), "haiku")
    if (!r.ok && ask.op !== "intent" && NOT_CONNECTED.has(r.reason)) skip.trip(r.reason)
    return r
  }
  const hedge = (ask: FrontAsk): Promise<FrontReply> =>
    new Promise<FrontReply>((resolve) => {
      const t0 = now()
      let done = false
      let cancel: () => void = () => {}
      let h: FrontReply | null = null
      let l: FrontReply | null = null
      let started = false
      const finish = (r: FrontReply) => {
        if (done) return
        done = true
        cancel()
        resolve({ ...r, ms: now() - t0 })
      }
      const startLocal = () => {
        if (started || done) return
        started = true
        cancel()
        void local.call(ask).then((r) => {
          l = r
          settle()
        })
      }
      const decisive = (r: FrontReply | null) => !!r && r.ok && r.op === "decide" && r.decision.kind !== "unsure"
      const settle = () => {
        if (done) return
        if (h && h.ok) return finish(h)
        if (l && decisive(l)) return finish(tag(l, "local"))
        if (!h) return // Haiku still pending: an unsure or failed 2B waits for it
        // Haiku failed.
        if (!FALLBACK.has(h.reason)) return finish(h)
        if (!started) return startLocal()
        if (!l) return // the 2B is still running
        finish(l.ok ? tag(l, "local") : h)
      }
      cancel = timer(startLocal, HEDGE_MS)
      void askHaiku(ask).then((r) => {
        h = r
        settle()
      })
    })
  return {
    name: "haiku",
    async call(ask: FrontAsk): Promise<FrontReply> {
      const plain = ask.op === "decide" && !ask.several
      const remembered = skip.active()
      if (remembered === null && opts.warm && plain) return hedge(ask)
      let first: FrontReply
      if (remembered !== null) first = fail(remembered, "haiku")
      else first = await askHaiku(ask)
      if (first.ok || !FALLBACK.has(first.reason) || !plain) return first
      const second = await local.call(ask)
      if (!second.ok) return { ...first, ms: first.ms + second.ms }
      return { ...tag(second, "local"), ms: first.ms + second.ms }
    },
  }
}

/** The source for this send, from the setting. Null: nobody reads it. */
export function chooseSource(mode: FrontMode | null | undefined, haiku: FrontSource, local: FrontSource, state: LocalState, skip?: Skip, timer?: Timer): FrontSource | null {
  switch (mode ?? "haiku") {
    case "off":
      return null
    case "local":
      return state.usable ? localOnly(local) : unavailable(state.why)
    case "both":
      return state.usable ? both(haiku, local) : haiku
    default:
      return state.usable ? haikuFirst(haiku, local, skip, { warm: state.warm, timer }) : haiku
  }
}

/** What the Settings row says about the 2B. */
export type LocalShown = "none" | "downloading" | "paused" | "preparing" | "ready" | "slow" | "failed" | "unsupported"

/** The 2B's state from the app's status (`local_status`). `ready` is the only usable one. */
export function localState(status: { state: LocalShown; serving?: boolean } | null | undefined): LocalState {
  const s = status?.state
  if (s === "ready") return { usable: true, warm: status?.serving === true }
  return { usable: false, why: s === "slow" ? "too_slow" : "not_installed" }
}
