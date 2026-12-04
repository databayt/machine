// gabriel — the TS face of rust.rs (Tauri IPC): Jibril splits an ask into steps. Outside the app these say so.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { PlanOpened, PlanPreview, PlanStatus } from "./types"

export type { ChildRow, OpenedStep, PlanOpened, PlanPreview, PlanStatus, PlanStep } from "./types"

const P = "plugin:gabriel|"

/** The dry run: what opening would create. Runs a model, so it can take minutes. An empty `id` means the planner refused. */
export async function gabrielPlan(ask: string, repo: string | null): Promise<PlanPreview> {
  if (!isTauri()) throw new Error("planning needs the machine app")
  return invoke<PlanPreview>(`${P}gabriel_plan`, { ask, repo })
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
