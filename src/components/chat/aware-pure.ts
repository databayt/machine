// chat — the company context of a NEW chat on Kun, as `ask` takes it (`gabriel/types.ts` Aware).
// Pure: no React, no IPC, the clock passed in (node --test src/components/chat/aware.test.ts).
import type { Aware } from "../gabriel/types.ts"
import { awareness } from "../gabriel/intent-pure.ts"
import type { TeamResponse } from "../network/types.ts"
import type { BoardSprint } from "../pack/types.ts"
import type { ChatCtx } from "./context-vector.ts"

/**
 * Whether a run can carry the snapshot at all: Kun's own run, a new session, the setting on. Rust refuses every other lane too;
 * this keeps the page from building it, and from saying it was used.
 */
export function carriesAware(o: { target: string; session: string | null; resumed: boolean; setting: boolean }): boolean {
  return o.setting && o.target === "kun" && !o.session && !o.resumed
}

/**
 * The snapshot, or null when it holds nothing. `private` is false only when the sprint task's own flag is exactly false (a task a
 * kun did not flag reads as private, and its title is never sent). `text` is the person's own words: `related` comes from them,
 * never from a filled formula (pass "" for a request that has no words of its own).
 */
export function awareOf(
  ctx: ChatCtx,
  login: string,
  at: Date,
  o: { sprint?: BoardSprint | null; team?: TeamResponse | null; text?: string; doing?: string[] },
): Aware | null {
  const a = awareness(ctx, login, at, o)
  const flag = (ref: string): boolean => o.sprint?.tasks.find((t) => t.issue === ref)?.private === false
  const task = a.task ? { ref: a.task.ref, title: flag(a.task.ref) ? a.task.title : null, due: a.task.due, private: !flag(a.task.ref) } : null
  const related = a.related ? { ref: a.related.ref, title: flag(a.related.ref) ? a.related.title : null, due: null, private: !flag(a.related.ref) } : null
  const sprint = a.sprint
  const team = a.team && (a.team.lead || a.team.online.length) ? a.team : null
  const doing = o.doing ?? []
  if (!sprint && !task && !related && !team && !doing.length) return null
  return { dept: ctx.dept, sprint, task, related, team, doing }
}

/** One line for the folded trace: what the snapshot held. */
export function awareLine(a: Aware, isAr: boolean): string {
  const bits: string[] = []
  if (a.sprint) bits.push(isAr ? `السبرنت ${a.sprint.number}` : `sprint ${a.sprint.number}`)
  if (a.task) bits.push(isAr ? "مهمتك" : "your task")
  if (a.related) bits.push(isAr ? "مهمة قد تتعلق" : "a related task")
  if (a.team?.online.length) bits.push(isAr ? `${a.team.online.length} متصلون` : `${a.team.online.length} online`)
  if (a.doing.length) bits.push(isAr ? "ما كنت تفعله" : "what you were doing")
  return bits.join(" · ")
}
