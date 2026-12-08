// gabriel — the contracts of one piece of work entering Machine: what was asked, by whom, in which situation.
// Types only. The structured task is the gate's own `TaskSpec` (gate/types.ts); nothing here restates its fields.
// Built by intent-pure.ts. No Rust twin: no Rust code reads these.
import type { TaskSource, TaskSpec } from "../gate/types.ts"

/** Who started the work: the person, the app itself, or an agent acting for a person. */
export type ActorKind = "user" | "system" | "delegate"

export interface Actor {
  /** The person's login. */
  id: string
  /** The department they work in. */
  role: string
  kind: ActorKind
}

export type WorkOrigin = "chat" | "voice" | "terminal" | "issue" | "loop" | "integration"

/** `draft`: still being typed. `proposed`: shown for a yes. Then the answer. */
export type WorkStatus = "draft" | "proposed" | "accepted" | "rejected"

/** One fact the intent was derived from, and how sure it is (the gate's own words for both). */
export interface ContextReference {
  kind: TaskSource["kind"]
  value: string | null
  authority: TaskSource["authority"]
}

/** One piece of work entering Machine, whatever door it came through. */
export interface WorkIntent {
  version: 1
  /** The task's own id: an intent and its task are one piece of work. */
  id: string
  origin: WorkOrigin
  /** The issue or message it came from, when there is one. */
  sourceRef: string | null
  actor: Actor
  /** The request as understood: refined, else corrected. The raw text is `spec.original`. */
  objective: string
  spec: TaskSpec
  status: WorkStatus
  /** The intent this one is a part of. */
  parentId: string | null
  contextRefs: ContextReference[]
}

/** The situation the work is asked in: a plain snapshot, never a model call. */
export interface AwarenessContext {
  /** ISO time the snapshot was taken. */
  ts: string
  profile: { login: string; dept: string; sub: string | null }
  workspace: { repo: string | null; block: string | null }
  /** `databayt/<repo>#<n>`, or null. */
  issue: string | null
  environment: { health: string | null; lang: "en" | "ar"; target: string }
  /** The department's sprint while it runs; null once it is over or when the board sent none. `daysLeft` is 0 on the last day. */
  sprint: { number: number; goal: string; daysLeft: number } | null
  /** The person's own open sprint task. `title` is null when the task is private, `due` when it has none. */
  task: { ref: string; title: string | null; due: string | null } | null
  /** An open, non-private sprint task the message seems to be about; null when none, or when it is the person's own `task`. */
  related: { ref: string; title: string } | null
  /** The department's people: the lead (no client-side source yet: always null) and those online now, never the person. */
  team: { lead: string | null; online: string[] } | null
}
