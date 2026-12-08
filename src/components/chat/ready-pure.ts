// chat — which agents and seats are ready to take a message. Only a ready target is listed; a saved one that is not ready is
// replaced by Kun for now and comes back when it is ready again. Pure: no React, no IPC (node --test src/components/chat/ready.test.ts).
import { matchRow, splitAsk } from "./command-pure.ts"
import { KUN, mentionTarget, targetRows, type Target, type TargetRow } from "./target-pure.ts"

export type Reason = "login" | "limit" | "restricted" | "missing" | "unknown"

/** One answer of `plugin:chat|ready`. Local until the generated type exists. */
export interface Ready {
  target: Target
  ready: boolean
  reason: Reason | null
  /** When a limit lifts, as the app says it. */
  until: string | null
}

/** Not asked yet (only Kun is shown), the command does not exist (an older app: today's lists), or the answer. */
export type ReadyState = { kind: "pending" } | { kind: "missing" } | { kind: "ok"; list: readonly Ready[] }

export const PENDING: ReadyState = { kind: "pending" }

/** The rows `plugin:chat|ready` answered as not ready. Empty unless there is an answer. */
export function notReady(state: ReadyState): Map<Target, Ready> {
  const out = new Map<Target, Ready>()
  if (state.kind === "ok") for (const r of state.list) if (!r.ready && r.target !== KUN) out.set(r.target, r)
  return out
}

/**
 * Why a target is not ready, or null when it is. With a real answer the command has a row for every agent and every seat with an
 * adapter, so a target with no row is not ready either (reason unknown). Kun is always ready. Only when the command does not
 * exist (an older app) or has not answered yet is nothing known.
 */
export function blockInfo(state: ReadyState, target: Target): Ready | null {
  if (state.kind !== "ok" || target === KUN) return null
  const row = state.list.find((r) => r.target === target)
  if (row?.ready) return null
  return row ?? { target, ready: false, reason: "unknown", until: null }
}

/** Known not to be ready (see `blockInfo`). */
export const isBlocked = (state: ReadyState, target: Target): boolean => blockInfo(state, target) !== null

/** The targets that are ready, for `setReadiness`; null when nothing is known (no answer yet, or an older app). */
export const readySet = (state: ReadyState): Set<Target> | null =>
  state.kind === "ok" ? new Set(state.list.filter((r) => r.ready).map((r) => r.target)) : null

/** The rows that may be shown: Kun alone until the first answer, every row for an older app, else only the rows that answered ready. */
export function readyRows<T extends Pick<TargetRow, "target" | "group">>(rows: readonly T[], state: ReadyState): T[] {
  if (state.kind === "missing") return [...rows]
  if (state.kind === "pending") return rows.filter((r) => r.group === "kun")
  return rows.filter((r) => r.group === "kun" || !isBlocked(state, r.target))
}

/** The rows a real answer hides (named by a person, they get the reason instead of "unknown"). Empty before an answer. */
export const hiddenRows = <T extends Pick<TargetRow, "target" | "group">>(rows: readonly T[], state: ReadyState): T[] =>
  state.kind === "ok" ? rows.filter((r) => r.group !== "kun" && isBlocked(state, r.target)) : []

/** The picker's rows, `targetRows` filtered by readiness: the one place the lists (Send to, /model, /agent, /ask, a mention by name) are made. */
export const readyTargetRows = (installed: ReadonlySet<string> | null, seats: { id: string; name: string }[], kunName: string, state: ReadyState): TargetRow[] =>
  readyRows(targetRows(installed, seats, kunName), state)

/** Where a message goes now: the saved target, or Kun while it is known not to be ready. The saved choice itself is never changed. */
export const effectiveTarget = (saved: Target, state: ReadyState): Target => (isBlocked(state, saved) ? KUN : saved)

type Words = { en: string; ar: string }

const PHRASE: Record<Reason, Words> = {
  login: { en: "needs a sign-in", ar: "يحتاج إلى تسجيل الدخول" },
  limit: { en: "has reached its limit", ar: "بلغ حدّه" },
  restricted: { en: "is restricted", ar: "مقيّد" },
  missing: { en: "is not installed", ar: "غير مثبّت" },
  unknown: { en: "is not ready", ar: "غير جاهز" },
}

const TODO: Record<Reason, Words> = {
  login: { en: "sign in from Settings", ar: "سجّل الدخول من الإعدادات" },
  limit: { en: "wait for it to lift", ar: "انتظر حتى يزول" },
  restricted: { en: "check the account", ar: "راجع الحساب" },
  missing: { en: "install it from Settings", ar: "ثبّته من الإعدادات" },
  unknown: { en: "try again later", ar: "حاول لاحقاً" },
}

const pick = (w: Words, isAr: boolean) => (isAr ? w.ar : w.en)

/** What to do about it: a chat seat is signed in on the Brainstorm page, a picture seat in the Chrome that draws, an agent from Settings. */
function todo(target: Target, reason: Reason): Words {
  if (target.startsWith("seat:") && (reason === "login" || reason === "unknown")) return { en: "open Brainstorm and sign in once", ar: "افتح صفحة العصف الذهني وسجّل الدخول مرة واحدة" }
  if (target.startsWith("image:") && reason === "login") return { en: "sign in on its site in the Chrome Kun uses", ar: "سجّل الدخول في موقعه من متصفح Chrome الذي يستخدمه كُن" }
  return TODO[reason]
}
const withUntil = (r: Ready, isAr: boolean): string => {
  const base = pick(PHRASE[r.reason ?? "unknown"], isAr)
  return r.reason === "limit" && r.until ? `${base} ${isAr ? "حتى" : "until"} ${r.until}` : base
}

/** The muted line when the saved target is not ready: why, and that the chat uses Kun. Null when nothing needs saying. */
export function fallbackNote(saved: Target, state: ReadyState, name: string, isAr: boolean): string | null {
  const r = blockInfo(state, saved)
  if (!r) return null
  const so = isAr ? "لذا تستخدم هذه المحادثة كُن" : "so this chat uses Kun"
  return `${name} ${withUntil(r, isAr)}${isAr ? "،" : ","} ${so}`
}

/** `/status` → "Not ready": one line per target, with the reason and what to do in a few words. Empty when all are ready. */
export function notReadyLines(state: ReadyState, nameOf: (t: Target) => string, isAr: boolean): string[] {
  return [...notReady(state).values()].map((r) => `\u2066${nameOf(r.target)}\u2069: ${withUntil(r, isAr)} — ${pick(todo(r.target, r.reason ?? "unknown"), isAr)}`)
}

// ---- /image ----

/**
 * The picture seat a `/image` uses. A seat named and not ready gives its reason; none named takes the first ready one of
 * `seats` (in order). `seat: null` with no `blocked` cannot happen unless `seats` is empty.
 */
export function imageSeat(
  requested: string | null,
  state: ReadyState,
  seats: readonly string[],
): { seat: string | null; blocked: { seat: string; reason: Reason } | null } {
  const why = (s: string) => blockInfo(state, `image:${s}`) ?? undefined
  if (requested) {
    const r = why(requested)
    return r ? { seat: null, blocked: { seat: requested, reason: r.reason ?? "unknown" } } : { seat: requested, blocked: null }
  }
  const first = seats.find((s) => !why(s))
  if (first) return { seat: first, blocked: null }
  const r = seats[0] ? why(seats[0]) : undefined
  return { seat: null, blocked: seats[0] ? { seat: seats[0], reason: r?.reason ?? "unknown" } : null }
}

/** `/image` is offered when some picture seat is ready (and not before the first answer). */
export const imageOffered = (state: ReadyState, seats: readonly string[]): boolean =>
  state.kind === "missing" || (state.kind === "ok" && seats.some((s) => !isBlocked(state, `image:${s}`)))

/** "ChatGPT needs a sign-in: sign in from Settings." */
export const blockedLine = (target: Target, name: string, reason: Reason, isAr: boolean): string => `${name} ${pick(PHRASE[reason], isAr)}: ${pick(todo(target, reason), isAr)}.`

export const imageBlockedLine = (seat: string, reason: Reason, isAr: boolean): string => blockedLine(`image:${seat}`, targetLabel(`seat:${seat}`), reason, isAr)

/**
 * `/ask`, `/agent`, `/model` or a mention by name ("ask Codex to…") naming a target that exists but is hidden because it is not
 * ready: the reason and what to do, not "unknown agent". Null when the words name none of `hidden`.
 */
export function namedUnready(cmd: "ask" | "agent" | "model" | "mention", arg: string, hidden: readonly TargetRow[], state: ReadyState, isAr: boolean): string | null {
  if (!hidden.length) return null
  const row = cmd === "ask" ? splitAsk(arg, hidden).row : cmd === "mention" ? (hidden.find((r) => r.target === mentionTarget(arg, [...hidden])) ?? null) : (() => {
    const m = matchRow(arg.trim().split(/\s+/)[0] ?? "", hidden)
    return m.kind === "pick" ? m.row : null
  })()
  if (!row) return null
  const info = blockInfo(state, row.target)
  return info ? blockedLine(row.target, row.name, info.reason ?? "unknown", isAr) : null
}

// ---- a run that failed on the sign-in, a limit or a restriction ----

export type FailKind = "login" | "limit" | "restricted" | "private"

/** What a private chat says when Rust refuses a run that would go to another agent or a fallback. */
export const PRIVATE_REFUSED = {
  en: "This chat is private (a CRM record is in it), so the run was refused: it can only run on Claude, and nothing was sent anywhere else. Check Settings → Model, or start a new chat.",
  ar: "هذه المحادثة خاصة (فيها سجل عميل)، فرُفض التشغيل: لا تعمل إلا على Claude ولم يُرسل شيء إلى جهة أخرى. راجع الإعدادات ← النموذج أو ابدأ محادثة جديدة.",
}

/**
 * The words of a failed run without Rust's raw prefix (`login: ChatGPT needs you to sign in`), and which kind it was.
 * English keeps the sentence Rust wrote; Arabic says it in its own words. Anything else is returned as it came.
 */
export function plainFailure(raw: string, isAr: boolean, inPrivate = false): { kind: FailKind | null; text: string } {
  // In a private chat a refusal that names privacy is Rust saying the run would have left Claude, whatever its prefix.
  if (inPrivate && !/^\s*(login|limit|restricted):/i.test(raw) && /\b(private|privacy)\b/i.test(raw)) return { kind: "private", text: isAr ? PRIVATE_REFUSED.ar : PRIVATE_REFUSED.en }
  const m = /^\s*(login|limit|restricted|private):\s*([\s\S]*)$/i.exec(raw)
  if (!m) return { kind: null, text: raw }
  const kind = m[1]!.toLowerCase() as FailKind
  const rest = m[2]!.trim()
  const ar: Record<FailKind, string> = { login: "يحتاج هذا الوكيل إلى تسجيل الدخول.", limit: "بلغ هذا الوكيل حدّه.", restricted: "هذا الحساب مقيّد.", private: PRIVATE_REFUSED.ar }
  const en: Record<FailKind, string> = { login: "This agent needs a sign-in.", limit: "This agent has reached its limit.", restricted: "This account is restricted.", private: PRIVATE_REFUSED.en }
  return { kind, text: kind === "private" ? (isAr ? PRIVATE_REFUSED.ar : PRIVATE_REFUSED.en) : isAr ? ar[kind] : rest || en[kind] }
}

const SEAT_NAMES: Record<string, string> = { chatgpt: "ChatGPT", gemini: "Gemini", deepseek: "DeepSeek", glm: "GLM", perplexity: "Perplexity", claude: "Claude (web)", grok: "Grok" }
const AGENT_NAMES: Record<string, string> = { claude: "Claude Code", codex: "Codex", agy: "Antigravity", opencode: "opencode", hermes: "Hermes" }

/** A target's name as a sentence says it, with no list to look it up in (a target that is not listed any more). */
export function targetLabel(target: Target): string {
  if (target === KUN) return "Kun"
  const [kind, id = ""] = [target.slice(0, target.indexOf(":")), target.slice(target.indexOf(":") + 1)]
  if (kind === "image") return `${SEAT_NAMES[id] ?? id} (/image)`
  return (kind === "seat" ? SEAT_NAMES[id] : AGENT_NAMES[id]) ?? id
}
