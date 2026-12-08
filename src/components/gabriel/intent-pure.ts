// gabriel — builds the work contracts (intelligence.ts) from what the gate and the home already know.
// Pure: no React, no IPC, no clock of its own (node --test src/components/gabriel/intent.test.ts).
import type { ChatCtx } from "../chat/context-vector.ts"
import { focusIssue } from "../chat/focus.ts"
import type { TaskSpec } from "../gate/types.ts"
import { withOnline } from "../machines/format.ts"
import type { TeamResponse } from "../network/types.ts"
import type { BoardSprint } from "../pack/types.ts"
import type { Actor, AwarenessContext, WorkIntent, WorkOrigin, WorkStatus } from "./intelligence.ts"
import { matchTask } from "./sprint-pure.ts"

/** At most this many names of people online. */
export const MAX_ONLINE = 5

/** The intent behind one gated task. A spoken task came in by voice unless the caller says otherwise. */
export function workIntent(
  spec: TaskSpec,
  actor: Actor,
  o: { origin?: WorkOrigin; status?: WorkStatus; sourceRef?: string | null; parentId?: string | null } = {},
): WorkIntent {
  const spoken = spec.sources.some((s) => s.kind === "voice")
  return {
    version: 1,
    id: spec.id,
    origin: o.origin ?? (spoken ? "voice" : "chat"),
    sourceRef: o.sourceRef ?? null,
    actor,
    objective: spec.refined ?? spec.corrected,
    spec,
    status: o.status ?? "draft",
    parentId: o.parentId ?? null,
    contextRefs: spec.sources.map((s) => ({ kind: s.kind, value: s.value ?? null, authority: s.authority })),
  }
}

/** Whole days from the local day of `at` to the sprint's last day (`YYYY-MM-DD`); null when the date is not one. 0 on the last day, negative after it. */
export function daysUntil(end: string, at: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end.trim())
  if (!m) return null
  const last = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const today = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())
  return Math.round((last - today) / 86_400_000)
}

/**
 * The home's context as a snapshot: an empty pick is null, never "".
 * `o` is what the page knows besides the pick: the department's board sprint, the team response and the message so far.
 * Nothing in it is read from a clock: `at` is the only time.
 */
export function awareness(
  ctx: ChatCtx,
  login: string,
  at: Date,
  o: { sprint?: BoardSprint | null; team?: TeamResponse | null; text?: string } = {},
): AwarenessContext {
  // A sprint that is over (or has no readable end) is no sprint: nothing of it reaches the snapshot.
  const left = o.sprint ? daysUntil(o.sprint.end, at) : null
  const sprint = o.sprint && left !== null && left >= 0 ? o.sprint : null
  const goal = sprint ? (ctx.lang === "ar" ? sprint.goal.ar || sprint.goal.en : sprint.goal.en || sprint.goal.ar).trim() : ""
  const own = sprint ? focusIssue({ task: null, sprint, login, dept: ctx.dept }) : null
  const ownTask = own ? sprint?.tasks.find((t) => t.issue === own.ref) : undefined
  const near = sprint && o.text ? matchTask(o.text, sprint.tasks) : null
  const me = login.trim().toLowerCase()
  return {
    ts: at.toISOString(),
    profile: { login, dept: ctx.dept, sub: ctx.sub || null },
    workspace: { repo: ctx.repo || null, block: ctx.block || null },
    issue: ctx.issue || null,
    environment: { health: ctx.health || null, lang: ctx.lang, target: `${ctx.target.kind}:${ctx.target.id}` },
    sprint: sprint && left !== null ? { number: sprint.number, goal, daysLeft: left } : null,
    task: own ? { ref: own.ref, title: ownTask?.private === false ? own.title : null, due: ownTask?.due ?? null } : null,
    related: near?.issue && near.issue !== own?.ref ? { ref: near.issue, title: near.title.trim() } : null,
    team: o.team
      ? {
          // No client-side source names a department's lead: PackInfo.lead is an agent, not a person. Stays null.
          lead: null,
          online: o.team.machines
            .map((m) => withOnline(m, at.getTime()))
            .filter((m) => m.online && m.login.trim().toLowerCase() !== me && m.departments.includes(ctx.dept) && m.name.trim())
            .map((m) => m.name.trim())
            .sort((a, b) => a.localeCompare(b))
            .slice(0, MAX_ONLINE),
        }
      : null,
  }
}
