// front — the decision logic for a first message, pure: no React, no IPC (node --test src/components/front/flow.test.ts).
// `frontStage` asks a source (decide, and brief in parallel when the text is loose and the source writes briefs; a serial source
// is asked for the brief after the decision, and only when the message runs on; "This computer" writes none, so its loose text keeps today's refine) and turns the answer into one of three
// outcomes: an answer, the split card, or "run on" with the gate's result and maybe a brief. It never throws and never
// widens what the gate decided: the gate's department and formula stand; the model may fill what the gate left open.
import { alreadyFormula, isLoose, packFor } from "../gate/pure.ts"
import type { Gate, GatePack } from "../gate/types.ts"
import { severalJobs } from "./several.ts"
import type { FrontAsk, FrontBrief, FrontDecision, FrontNote, FrontReply, FrontSource } from "./types.ts"

/** The server refuses longer text (kun's `FRONT_TEXT_MAX` and `FRONT_SPLIT_TEXT_MAX`); counted in UTF-16 units, as it counts. */
export const TEXT_MAX = 6000
export const SPLIT_MAX = 4000

/** What the gate placed clearly (a department, a formula, and not loose) pays no wait. */
export const gateLeftOpen = (g: Pick<Gate, "dept" | "formula" | "loose">): boolean => !(g.dept && g.formula && !g.loose)

/**
 * The route of `pack` that means `meaning`: a route is named by its id and run by its mode, so `plan` is the one that runs
 * read-only, `quick` and `do` are the working routes of those names. A pack without one answers null, and the gate's own
 * route stands.
 */
export function routeFor(pack: GatePack | null | undefined, meaning: "quick" | "do" | "plan"): GatePack["routes"][number] | null {
  const routes = pack?.routes ?? []
  if (meaning === "plan") return routes.find((r) => r.id === "plan" && r.mode === "plan") ?? routes.find((r) => r.mode === "plan") ?? null
  return routes.find((r) => r.id === meaning && r.mode !== "plan") ?? null
}

const L = {
  en: { open: "Open questions (ask if the answer changes the result, never guess)", words: "The person's own words" },
  ar: { open: "أسئلة مفتوحة (اسأل إن غيّر الجواب النتيجة، ولا تخمّن)", words: "كلام الشخص بنصه" },
} as const

/**
 * The text the worker is asked: the brief's task and details, what is still missing as open questions, and the person's own
 * words, always, so a rewrite never costs them anything. It has no `## Task` heading: `enhance` puts it under Task itself.
 */
export function briefText(b: FrontBrief, original: string, ar: boolean): string {
  const l = L[ar ? "ar" : "en"]
  const parts = [b.task.trim()]
  if (b.details.length) parts.push(b.details.map((d) => `- ${d}`).join("\n"))
  if (b.missing.length) parts.push(`${l.open}:\n${b.missing.map((m) => `- ${m}`).join("\n")}`)
  parts.push(`${l.words}:\n${original.trim()}`)
  return parts.join("\n\n")
}

const FAILED: FrontReply = { ok: false, reason: "error", ms: 0 }
const safely = (source: FrontSource, ask: FrontAsk): Promise<FrontReply> => Promise.resolve().then(() => source.call(ask)).catch(() => FAILED)

export interface FrontStageInput {
  gate: Gate
  packs: GatePack[]
  /** The person's words (without any references block): the brief keeps them as they were typed. */
  original: string
  /** References are attached: nothing is answered over them. */
  hasRefs: boolean
  /** The gate found the text loose and a refine is available: the brief is asked for in parallel with the decision. */
  wantBrief: boolean
  lang: "ar" | "en"
  /** Null: no front layer (outside the app, a code agent or a chat seat is the target, ...). */
  source: FrontSource | null
  /** The gate as it would be had this department been chosen by hand (Rust reads it again; a refusal rejects and the gate stands). */
  rerun: (dept: string) => Promise<Gate>
  /** Whether a chat in this department may be offered the split card (its data is `own`). Asked only when a split is decided. */
  splitAllowed: (dept: string) => Promise<boolean>
}

export type FrontResult =
  | { kind: "run"; gate: Gate; brief: string | null; note: FrontNote | null }
  | { kind: "answer"; gate: Gate; reply: string; note: FrontNote }
  | { kind: "split"; gate: Gate; note: FrontNote }

const blank = (source: string | null): FrontNote => ({ source, kind: null, applied: null, reason: null, ms: null, briefMs: null })

export async function frontStage(i: FrontStageInput): Promise<FrontResult> {
  const g = i.gate
  if (!i.source) return { kind: "run", gate: g, brief: null, note: null }
  const source = i.source
  const base = blank(source.name)
  const skip = (reason: string): FrontResult => ({ kind: "run", gate: g, brief: null, note: { ...base, reason } })
  const text = g.corrected.trim()
  if (!text) return skip("empty")
  if (alreadyFormula(text)) return skip("formula")
  if (!gateLeftOpen(g)) return skip("placed")
  if (text.length > TEXT_MAX) return skip("too_long")

  const dept = g.dept
  const ar = i.lang === "ar" || /[؀-ۿ]/.test(i.original)
  const several = severalJobs(text, g.scores)
  const ask = (op: "decide" | "brief"): FrontAsk => ({ op, text, dept, several })
  // A source that writes no brief ("This computer": the 2B only decides) is never asked for one: nothing is missing, the refine
  // runs as it does today, and the trace shows no brief at all.
  const wantBrief = i.wantBrief && !source.noBrief
  let d: FrontReply
  let b: FrontReply | null
  if (source.serial) {
    // A slow or composite reader: the decision first, and the brief only when the message runs on (a greeting that is answered
    // or a message that opens the split card needs none, so it costs no second call). Never two calls at once.
    d = await safely(source, ask("decide"))
    const runsOn = d.ok && d.op === "decide" && (d.decision.kind === "delegate" || d.decision.kind === "unsure")
    b = wantBrief && runsOn ? await safely(source, ask("brief")) : null
  } else {
    ;[d, b] = await Promise.all([safely(source, ask("decide")), wantBrief ? safely(source, ask("brief")) : Promise.resolve(null)])
  }
  // The source that decided: a source that combines others names the one that answered.
  base.source = d.source ?? source.name

  // A usable brief replaces the refine, whatever the decision turns out to be.
  const brief = b && b.ok && b.op === "brief" && b.brief.task.trim() ? briefText(b.brief, i.original, ar) : null
  const briefMs = b ? b.ms : null
  const note: FrontNote = { ...base, briefMs }
  if (b && !brief) note.reason = b.ok ? "bad_reply" : b.reason

  if (!d.ok || d.op !== "decide") {
    const reason = d.ok ? "bad_reply" : d.reason
    return { kind: "run", gate: g, brief, note: { ...note, reason: note.reason ? `${reason}, brief: ${note.reason}` : reason, ms: d.ms, applied: brief ? "brief" : null } }
  }
  const dec: FrontDecision = d.decision
  const noted: FrontNote = { ...note, kind: dec.kind, ms: d.ms }
  const used = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null
  const runOn = (gate: Gate, applied: (string | null)[], reason: string | null = null): FrontResult => ({
    kind: "run",
    gate,
    brief,
    note: { ...noted, applied: used(...applied, brief ? "brief" : null), reason: reason ?? noted.reason },
  })

  switch (dec.kind) {
    case "answer": {
      // Small talk only: real work is never answered with a reply. The gate placing anything, or references attached, means work.
      if (g.dept !== null || g.formula !== null || i.hasRefs || !dec.reply.trim()) return runOn(g, [], "gate_placed")
      return { kind: "answer", gate: g, reply: dec.reply.trim(), note: { ...noted, applied: "answer" } }
    }
    case "split": {
      if (text.length > SPLIT_MAX) return runOn(g, [], "too_long")
      let ok = false
      try {
        ok = await i.splitAllowed(g.usedDept)
      } catch {
        ok = false
      }
      // A private department's chat is never offered a split: its steps would be public issues.
      if (!ok) return runOn(g, [], "private")
      return { kind: "split", gate: g, note: { ...noted, applied: "split" } }
    }
    case "delegate": {
      let next = g
      const applied: string[] = []
      let reason: string | null = null
      // The gate's own department stands. The model fills a missing one, and only with a department this person may use.
      if (g.dept === null && dec.dept) {
        if (!i.packs.some((p) => p.department === dec.dept)) reason = "unauthorised"
        else {
          let placed: Gate | null = null
          try {
            placed = await i.rerun(dec.dept)
          } catch {
            // the reader refused: the gate's own placement stands
            reason = "unreadable"
          }
          if (placed) {
            next = { ...placed, dept: dec.dept, loose: isLoose({ corrected: placed.corrected, dept: dec.dept }), why: [...placed.why, `front:${source.name}`] }
            applied.push(`dept ${dec.dept}`)
          }
        }
      }
      // The route: the department's own route with that meaning; a formula that names its route keeps it.
      const pack = packFor(i.packs, next.usedDept)
      const formulaRoute = next.formula ? pack?.formulas?.find((f) => f.id === next.formula)?.route : null
      const meant = dec.route && !(formulaRoute && pack?.routes.some((r) => r.id === formulaRoute)) ? routeFor(pack, dec.route) : null
      if (meant && meant.id !== next.route) {
        next = { ...next, route: meant.id, mode: meant.mode, agent: meant.agent ?? pack?.lead ?? null, lane: meant.lane ?? null }
        applied.push(`route ${meant.id}`)
      }
      return runOn(next, applied, reason ?? (dec.route && !meant && !formulaRoute ? "no_route" : null))
    }
    default:
      return runOn(g, [])
  }
}

/** A turn that ran nothing (the front layer answered it, or opened the split card): no session came of it. */
export interface Turn {
  result?: unknown
  front?: string
}

/**
 * Whether the next message is a new chat's first message: no real turn yet and no session. An answered or split turn ran no
 * agent, so what follows it goes through the full first-message path again.
 */
export const isFresh = (messages: readonly Turn[], session: string | null): boolean => !session && messages.every((m) => !!m.result || !!m.front)
