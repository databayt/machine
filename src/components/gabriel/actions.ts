// gabriel — the TS face of mod.rs (Tauri IPC): Jibril splits an ask into steps. Outside the app these say so.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { PlanOpened, PlanPreview, PlanResults, PlanRun, PlanStatus, StepChange, StepEdit } from "./types"

export type { ChildRow, OpenedStep, PlanOpened, PlanPreview, PlanResults, PlanRun, PlanStatus, PlanStep, StepEdit, StepResult } from "./types"

const P = "plugin:gabriel|"

/** The dry run: what opening would create. Runs a model, so it can take minutes. An empty `id` means the planner refused. */
export async function gabrielPlan(ask: string, repo: string | null): Promise<PlanPreview> {
  if (!isTauri()) throw new Error("planning needs the machine app")
  return invoke<PlanPreview>(`${P}gabriel_plan`, { ask, repo })
}

/** Changes to a previewed plan, checked by kun. A refusal comes back as `errors` with an empty `id`; the plan then stays as it was. */
export async function gabrielRevise(id: string, edits: StepEdit[]): Promise<PlanPreview> {
  if (!isTauri()) throw new Error("planning needs the machine app")
  return invoke<PlanPreview>(`${P}gabriel_revise`, { id, edits })
}

/** Opens the GitHub issues of a previewed plan. Only ever after the person presses Open. */
export async function gabrielOpen(id: string): Promise<PlanOpened> {
  if (!isTauri()) throw new Error("planning needs the machine app")
  return invoke<PlanOpened>(`${P}gabriel_open`, { id })
}

/** How far an opened plan's child issues have got. */
export async function gabrielStatus(parent: string): Promise<PlanStatus> {
  if (!isTauri()) throw new Error("planning needs the machine app")
  return invoke<PlanStatus>(`${P}gabriel_status`, { parent })
}

/** Each step's answer, for one joined answer. */
export async function gabrielResults(parent: string): Promise<PlanResults> {
  if (!isTauri()) throw new Error("planning needs the machine app")
  return invoke<PlanResults>(`${P}gabriel_results`, { parent })
}

/** Runs an opened plan's steps, or one of them (`once`). Only ever after the person's press. Rust keeps the run going. */
export async function gabrielRun(parent: string, once: boolean): Promise<PlanRun> {
  if (!isTauri()) throw new Error("running a plan needs the machine app")
  return invoke<PlanRun>(`${P}gabriel_run`, { parent, once })
}

/** Ends the step that is running. The steps already done stay done. */
export async function gabrielStop(parent: string): Promise<PlanRun | null> {
  if (!isTauri()) return null
  return invoke<PlanRun | null>(`${P}gabriel_stop`, { parent })
}

/** Where a plan's run stands; null when this app has not run it. */
export async function gabrielRunState(parent: string): Promise<PlanRun | null> {
  if (!isTauri()) return null
  return invoke<PlanRun | null>(`${P}gabriel_run_state`, { parent })
}

/** Every plan this app has run since it opened. */
export async function gabrielRuns(): Promise<PlanRun[]> {
  if (!isTauri()) return []
  return invoke<PlanRun[]>(`${P}gabriel_runs`)
}

/** Writes a change into a step that has not started. */
export async function gabrielChange(parent: string, n: number, text: string): Promise<StepChange> {
  return invoke<StepChange>(`${P}gabriel_change`, { parent, n, text })
}
