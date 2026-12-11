// chat — the home options, scored on the client: the station's superset (`board --all`) re-ranked by the context vector
// on every toggle (sub, block, target, model, effort, gear pick, typed terms) within one frame. No spawn per tap.
// The shapes are in score-board.ts, the signals in score-signals.ts. Pure: no React, no IPC (node --test src/components/chat/score.test.ts).
import type { ChatCtx } from "./context-vector.ts"
import { tokenize } from "./keywords.ts"
import { MAX_OPTIONS, type HomeOption } from "./options.ts"
import {
  type BoardCandidate, DAY_MS, DEFAULT_WEIGHTS, DISMISS_DAYS, FAMILY_MAX, HALF_LIFE_DAYS, POOL_CANDIDATES, SENTENCE_FLOOR, type OptionKind, type RankExtras, type ScoredOption, STALE_SHOWN,
} from "./score-board.ts"
import {
  TURN_MAX, UNHEALTHY, clean, effortFit, familyOf, fillVars, hasVar, norm, padded, phraseHit, poolWeights, roleRank, targetFit, urgencyByFormula, weightOf,
} from "./score-signals.ts"

export * from "./score-board.ts"
export { URGENT_DAYS, type SprintUrgency, TURN_MAX, effortFit, familyOf, fillVars, targetFit, urgencyByFormula, urgencyOf } from "./score-signals.ts"

interface Cand {
  c: BoardCandidate
  /** Pre-built row (a turn item or a board candidate after substitution). */
  home: HomeOption
  prompt: string | null
  set: Record<string, string>
  termsN: string[]
  pooled: boolean
  /** Pool signal known up front (a pool candidate is its own match). */
  poolSig?: number
}

// ---- rank -------------------------------------------------------------------------------------------

/**
 * Score every candidate against the context and return the top `limit` (three by default). Deterministic: ties break on
 * role (waiting, next, start) and then id. The first MAX_OPTIONS slots keep the diversity rules (no more than two of one id
 * family, one row per named formula, one "for you" row) unless nothing else is left; the slots after them are the rest in score order.
 */
export function rank(
  cands: BoardCandidate[], ctx: ChatCtx, weights: Record<string, number> | null | undefined, extras: RankExtras, limit: number = MAX_OPTIONS,
): ScoredOption[] {
  const w = weights ?? DEFAULT_WEIGHTS
  const isAr = ctx.lang === "ar"
  const log = new Map((extras.log ?? []).map((l) => [l.id, l]))
  const pool = extras.pool ?? []
  const poolW = poolWeights(pool, extras.nowMs)
  const poolNorm = pool.map((p) => padded(p.text))

  const items = new Map<string, Cand>()
  const show = (c: BoardCandidate) => clean(isAr ? c.label.ar || c.label.en : c.label.en || c.label.ar)

  for (const c of cands) {
    if (!c.id || items.has(c.id)) continue
    if (c.health_only && !UNHEALTHY(ctx.health)) continue
    let prompt: string | null = null
    if (c.prompt) {
      prompt = fillVars(c.prompt, ctx)
      if (prompt === null) continue
    }
    const set: Record<string, string> = {}
    let bad = false
    for (const [k, v] of Object.entries(c.set ?? {})) {
      const f = fillVars(v, ctx)
      if (f === null) { bad = true; break }
      set[k] = f
    }
    if (bad) continue
    const isPrompt = c.action === "prompt"
    const isFill = c.action === "fill"
    const home: HomeOption = {
      key: c.id,
      formula: isFill ? c.id : null,
      logId: c.id,
      label: show(c) || c.id,
      icon: c.icon,
      set,
      prompt: isPrompt ? prompt : null,
      route: c.route,
      refine: isPrompt,
      labelEn: clean(c.label.en) || c.id,
    }
    items.set(c.id, { c, home, prompt, set, termsN: (c.terms ?? []).map(norm).filter(Boolean), pooled: false })
  }

  // "For you": the turn's rows become candidates carrying waiting=1. A row the board already has just gains the signal.
  const waiting = new Set<string>()
  const fromTurn = new Set<string>()
  for (const t of extras.turn ?? []) {
    const id = t.logId ?? t.key
    if (!id) continue
    if (items.has(id)) { waiting.add(id); continue }
    const c: BoardCandidate = {
      id, kind: t.formula ? "formula" : "quick", action: t.formula ? "fill" : "prompt", role: "waiting",
      label: { en: t.labelEn, ar: t.label }, icon: t.icon, route: t.route, lane: null, set: t.set, prompt: t.prompt,
      open: null, exec: null, repos: [], subs: [], blocks: [], terms: [],
      base: { waiting: 1, continue: 0, sprint: 0, drive: 0, due: 0, habit: 0, repo: 0 }, why: ["for you"], health_only: false,
    }
    items.set(id, { c, home: { ...t, key: id }, prompt: t.prompt, set: t.set, termsN: [], pooled: false })
    waiting.add(id)
    fromTurn.add(id)
  }

  // The most-used pool prompts join as prompt candidates; their pool signal is their own weight.
  const order = pool.map((_p, i) => i).sort((a, b) => poolW[b]! - poolW[a]! || pool[a]!.text.localeCompare(pool[b]!.text)).slice(0, POOL_CANDIDATES)
  for (const i of order) {
    const text = clean(pool[i]!.text)
    if (!text) continue
    const id = `pool.${norm(text).replace(/\s+/g, "-").slice(0, 40)}`
    if (items.has(id)) continue
    const c: BoardCandidate = {
      id, kind: "quick", action: "prompt", role: "start", label: { en: text, ar: text }, icon: null, route: null, lane: null,
      set: {}, prompt: text, open: null, exec: null, repos: [], subs: [], blocks: [],
      terms: tokenize(text).map((t) => t.norm).filter((t) => t.length >= 4),
      base: { waiting: 0, continue: 0, sprint: 0, drive: 0, due: 0, habit: 0, repo: 0 }, why: [], health_only: false,
    }
    const home: HomeOption = { key: id, formula: null, logId: id, label: text, icon: null, set: {}, prompt: text, route: null, refine: true, labelEn: text }
    items.set(id, { c, home, prompt: text, set: {}, termsN: c.terms.map(norm), pooled: true, poolSig: poolW[i]! })
  }

  // Gear picks count like typed words: a picked "Fix a bug" lifts the formulas that say it.
  const gearWords = Object.values(ctx.gearPicks ?? {}).flatMap((v) => tokenize(String(v)).map((t) => t.norm)).filter((t) => t.length >= 3)
  const typedN = [...new Set([...ctx.typed, ...gearWords].map(norm).filter(Boolean))]
  const subN = norm(ctx.sub)
  const blockN = norm(ctx.block)
  const nowMs = extras.nowMs
  const urgent = urgencyByFormula(extras.sprint, nowMs)
  // The sentence reader's score per formula id: the words typed beyond any name the app detected.
  const read = new Map<string, number>()
  for (const r of extras.read ?? []) if (r && typeof r.id === "string" && Number.isFinite(r.score) && r.score > (read.get(r.id) ?? 0)) read.set(r.id, Math.min(1, r.score))

  const scored: ScoredOption[] = []
  for (const [id, it] of items) {
    const { c } = it
    const sig: Record<string, number> = {}
    const base = c.base ?? ({} as BoardCandidate["base"])
    for (const k of ["waiting", "continue", "sprint", "drive", "due", "habit", "repo"] as const) sig[k] = Number(base[k]) || 0
    if (waiting.has(id)) sig.waiting = 1

    const lc = (a: string[]) => (a ?? []).map(norm)
    const text = `${it.prompt ?? ""} ${Object.values(it.set).join(" ")}`
    sig.sub = ctx.sub && (lc(c.subs).includes(subN) || phraseHit(it.termsN, subN) || hasVar(c.prompt, "sub")) ? 1 : 0
    // A block named by the candidate is a full hit; with no block data, a picked block still means code work, so the
    // build/work lanes get half.
    sig.block = !ctx.block ? 0 : lc(c.blocks).includes(blockN) || phraseHit(it.termsN, blockN) || hasVar(c.prompt, "block") ? 1 : c.lane === "build" || c.lane === "work" ? 0.5 : 0
    sig.issue = ctx.issue && (hasVar(c.prompt, "issue") || Object.values(c.set ?? {}).some((v) => hasVar(v, "issue"))) ? 1 : 0
    const tf = targetFit(ctx.target.kind, c.lane)
    const ef = effortFit(ctx.model, ctx.effort, c.lane)
    sig.target = ef === null ? tf : (tf + ef) / 2

    let hit = 0
    for (const t of typedN) if (phraseHit(it.termsN, t) || (text && padded(text).includes(` ${t} `))) hit++
    sig.typed = typedN.length ? Math.min(1, hit / typedN.length) : 0

    if (it.poolSig !== undefined) sig.pool = it.poolSig
    else {
      let best = 0
      for (let i = 0; i < pool.length; i++) {
        if (poolW[i]! <= best) continue
        if (it.termsN.some((t) => t.length >= 3 && poolNorm[i]!.includes(` ${t} `))) best = poolW[i]!
      }
      sig.pool = best
    }

    const l = log.get(id)
    let pickedHere = false
    sig.urgent = Math.max(urgent.get(id) ?? 0, c.formula ? urgent.get(c.formula) ?? 0 : 0)
    // Quick actions only (a formula keeps the station's habit): picks in this repo and sub count fully, picks elsewhere half, fading by age.
    if (c.kind === "quick" && l && l.picks > 0) {
      const age = l.lastPickMs > 0 ? Math.max(0, nowMs - l.lastPickMs) / DAY_MS : 0
      const decay = 0.5 ** (age / HALF_LIFE_DAYS)
      sig.picked = l.picksHere > 0 ? Math.min(1, l.picksHere / 3) * decay : 0.5 * Math.min(1, l.picks / 3) * decay
      pickedHere = l.picksHere > 0
    }
    sig.dismiss = l && l.dismissals > 0 && l.lastDismissMs > 0 && nowMs - l.lastDismissMs <= DISMISS_DAYS * DAY_MS ? 1 : 0
    // Only a board formula reads: a turn item or a pool prompt is not what the sentence asked for.
    const said = c.kind === "formula" && !it.pooled && !fromTurn.has(id) ? read.get(id) ?? 0 : 0
    sig.sentence = said > SENTENCE_FLOOR ? said : 0
    sig.stale = l && l.shown >= STALE_SHOWN && l.picks === 0 ? 1 : 0

    let score = 0
    const why = [...(c.why ?? [])]
    for (const [k, v] of Object.entries(sig)) {
      const part = weightOf(w, k) * v
      score += part
    }
    for (const k of ["sub", "block", "issue", "target", "typed", "sentence", "pool", "picked", "urgent", "dismiss", "stale"]) {
      if (!sig[k]) continue
      const label =
        k === "sub" ? `sub: ${ctx.sub}` : k === "block" ? `block: ${ctx.block}` : k === "issue" ? `issue: ${ctx.issue}` :
        k === "target" ? `target: ${ctx.target.kind}${c.lane ? ` ${c.lane}` : ""}` : k === "typed" ? `typed: ${typedN.join(", ")}` : k === "sentence" ? `sentence: ${sig.sentence!.toFixed(2)}` :
        k === "pool" ? "often asked" : k === "picked" ? (pickedHere ? "you use this here" : "you use this") : k === "urgent" ? "your task, due soon" : k === "dismiss" ? "dismissed recently" : "shown, never tapped"
      if (weightOf(w, k) !== 0) why.push(label)
    }
    score = Math.round(score * 1e6) / 1e6

    const kind: OptionKind = c.action
    scored.push({
      ...it.home,
      id,
      kind,
      role: waiting.has(id) ? "waiting" : c.role,
      score,
      why,
      sig,
      open: c.open,
      exec: c.exec,
      runs: c.formula ?? null,
    })
  }

  scored.sort((a, b) => b.score - a.score || roleRank(a.role) - roleRank(b.role) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  // Diversity (the first MAX_OPTIONS slots only): at most FAMILY_MAX of one family, one row per named formula, TURN_MAX "for you"
  // rows; skipped rows backfill only when nothing else is left.
  const out: ScoredOption[] = []
  const skipped: ScoredOption[] = []
  const per = new Map<string, number>()
  const formulas = new Set<string>()
  let turns = 0
  for (const o of scored) {
    if (out.length >= MAX_OPTIONS) break
    if (fromTurn.has(o.id)) {
      if (turns >= TURN_MAX) { skipped.push(o); continue }
      turns++
    }
    const f = familyOf(o.id)
    const n = per.get(f) ?? 0
    if (n >= FAMILY_MAX || (o.runs && formulas.has(o.runs))) { skipped.push(o); continue }
    per.set(f, n + 1)
    if (o.runs) formulas.add(o.runs)
    out.push(o)
  }
  for (const o of skipped) {
    if (out.length >= MAX_OPTIONS) break
    out.push(o)
  }
  // The rest, in score order, including the rows the diversity rules skipped.
  if (limit > out.length) {
    const taken = new Set(out)
    for (const o of scored) {
      if (out.length >= limit) break
      if (!taken.has(o)) out.push(o)
    }
  }
  return out.slice(0, Math.max(limit, 0))
}

/** One short line per option for the trace's "why these three". */
export function explain(opts: ScoredOption[]): string[] {
  return opts.map((o, i) => {
    const why = o.why.length ? o.why.slice(0, 4).join(", ") : "no signal"
    return `${i + 1}. ${o.labelEn || o.id} (${o.id}) · ${o.score.toFixed(1)} · ${why}`
  })
}
