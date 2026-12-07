// gabriel — builds the work contracts (intelligence.ts) from what the gate and the home already know.
// Pure: no React, no IPC, no clock of its own (node --test src/components/gabriel/intent.test.ts).
import type { ChatCtx } from "../chat/context-vector.ts"
import type { TaskSpec } from "../gate/types.ts"
import type { Actor, AwarenessContext, WorkIntent, WorkOrigin, WorkStatus } from "./intelligence.ts"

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

/** The home's context as a snapshot: an empty pick is null, never "". */
export function awareness(ctx: ChatCtx, login: string, at: Date): AwarenessContext {
  return {
    ts: at.toISOString(),
    profile: { login, dept: ctx.dept, sub: ctx.sub || null },
    workspace: { repo: ctx.repo || null, block: ctx.block || null },
    issue: ctx.issue || null,
    environment: { health: ctx.health || null, lang: ctx.lang, target: `${ctx.target.kind}:${ctx.target.id}` },
  }
}
