// pack — the TS face of mod.rs (IPC to the local Rust plugin).
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import { forget, shared } from "@/lib/once"

import type { BoardAll } from "../chat/score"
import type { SyncEvent } from "../repos/types"
import type { Board, Filled, FormulaMeta, Health, LogEvent, Match, PackInfo, Questions, StationFocus } from "./types"

/** A department's title, fallback quick actions, frame and routes; null outside the machine app. */
export async function packInfo(department: string): Promise<PackInfo | null> {
  if (!isTauri()) return null
  return invoke<PackInfo>("plugin:pack|info", { department })
}

/**
 * The station's departure board: at most three options, already ordered. It never rejects: any failure
 * is an empty board, so the home falls back to the pack's quick actions.
 */
export async function board(
  department: string,
  repo: string | null,
  healthLevel: string | null,
  focus: Partial<StationFocus> | null = null,
): Promise<Board> {
  const empty: Board = { department, repo, options: [], error: null, sprint: null }
  if (!isTauri()) return empty
  try {
    return await shared(`pack:board:${JSON.stringify([department, repo, healthLevel, focus])}`, 2_000, () => invoke<Board>("plugin:pack|board", { department, repo, healthLevel, focus }))
  } catch (e) {
    return { ...empty, error: String(e) }
  }
}

/**
 * Every candidate the station scored for the home (`board --all`), with its weights; the client ranks
 * them. Null on any failure, or when the station is older and sends no candidates.
 */
export async function loadBoardAll(
  dept: string,
  repo: string | null,
  health: string | null,
  focus: StationFocus,
): Promise<BoardAll | null> {
  if (!isTauri()) return null
  try {
    const b = await shared(`pack:boardAll:${JSON.stringify([dept, repo, health, focus])}`, 2_000, () =>
      invoke<BoardAll>("plugin:pack|board", { department: dept, repo, healthLevel: health, focus, all: true }),
    )
    return b && Array.isArray(b.candidates) ? b : null
  } catch {
    return null
  }
}

/**
 * Runs one quick action's script (the pack's own `exec`, checked in Rust; only the id travels).
 * Never rejects: a failure is `{ ok: false, output }`.
 */
export async function runQuick(dept: string, repo: string | null, id: string): Promise<{ ok: boolean; output: string }> {
  if (!isTauri()) return { ok: false, output: "not in the app" }
  try {
    return await invoke<{ ok: boolean; output: string }>("plugin:pack|run_quick", { department: dept, repo, id })
  } catch (e) {
    return { ok: false, output: String(e) }
  }
}

/** One formula filled by the station's script (about 0.1 s, no model); rejects with a message on failure. */
export async function fill(
  department: string,
  id: string,
  repo: string | null,
  set: Record<string, string> = {},
  focus: Partial<StationFocus> | null = null,
): Promise<Filled> {
  if (!isTauri()) throw new Error("not in the machine app")
  return invoke<Filled>("plugin:pack|fill", { department, id, repo, set, focus })
}

/**
 * The slots a formula still asks (no model, about 0.1 s), for the question card. `set` is the one the fill
 * used, so slots already answered are skipped. Never rejects: any failure is no questions.
 */
export async function questions(
  department: string,
  id: string,
  repo: string | null,
  set: Record<string, string> = {},
): Promise<Questions> {
  const none: Questions = { id, questions: [], intro: null }
  if (!isTauri()) return none
  try {
    return await invoke<Questions>("plugin:pack|questions", { department, id, repo, set })
  } catch {
    return none
  }
}

/**
 * The Video department's settings tabs and choices (`station.mjs settings`), with the film's locked choices as
 * `current` when `project` is given. The raw JSON, never rejects: any failure (an older kun has no such command) is null.
 */
export async function stationSettings(department: string, repo: string | null, project: string | null): Promise<unknown> {
  return (await stationSettingsOrWhy(department, repo, project)).raw
}

/** As `stationSettings`, with the reason when it failed. A department that simply has no settings is not a failure. */
export async function stationSettingsOrWhy(department: string, repo: string | null, project: string | null): Promise<{ raw: unknown; error: string | null }> {
  if (!isTauri()) return { raw: null, error: null }
  try {
    const raw = await shared(`pack:settings:${JSON.stringify([department, repo, project])}`, 2_000, () => invoke<unknown>("plugin:pack|station_settings", { department, repo, project }))
    return { raw, error: null }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    return { raw: null, error: error === "no settings" ? null : error }
  }
}

/** The request the choices compose (`station.mjs compose`; `set` carries CHOICE keys; `sub` is the sub on screen, which decides the tabs that count). The raw JSON, null on any failure. */
export async function stationCompose(department: string, repo: string | null, project: string | null, set: Record<string, string> | null, sub: string | null = null): Promise<unknown> {
  if (!isTauri()) return null
  try {
    return await shared(`pack:compose:${JSON.stringify([department, repo, project, sub, set])}`, 2_000, () => invoke<unknown>("plugin:pack|station_compose", { department, repo, project, sub, set }))
  } catch {
    return null
  }
}

/** One stage of a film (`station.mjs stage`): its summary, lock and standard questions. The raw JSON, null on any failure. */
export async function stationStage(department: string, project: string, stage: string): Promise<unknown> {
  if (!isTauri()) return null
  try {
    return await invoke<unknown>("plugin:pack|station_stage", { department, project, stage })
  } catch {
    return null
  }
}

/** The plan of one formula (`station.mjs plan`). The raw JSON, null on any failure (an older kun has no such verb). */
export async function stationPlan(department: string, id: string, repo: string | null): Promise<unknown> {
  if (!isTauri()) return null
  try {
    return await invoke<unknown>("plugin:pack|station_plan", { department, id, repo })
  } catch {
    return null
  }
}

/** Typed text to a formula id; never rejects, no match is `{ id: null }`. */
export async function matchText(department: string, text: string, repo: string | null, focus: Partial<StationFocus> | null = null): Promise<Match> {
  const none: Match = { id: null, confidence: 0, dept: null, set: {}, read: [] }
  if (!isTauri()) return none
  try {
    return await invoke<Match>("plugin:pack|match_text", { department, text, repo, focus })
  } catch {
    return none
  }
}

/** The department's formulas (id, labels, intent, icon) for the slash menu; read-only, never rejects. */
export async function formulas(department: string): Promise<FormulaMeta[]> {
  if (!isTauri()) return []
  try {
    return await invoke<FormulaMeta[]>("plugin:pack|formulas", { department })
  } catch {
    return []
  }
}

/** Records a tap or a dismissal for the board's scoring (`~/.kun/machine/station-log.jsonl`); best effort. */
export async function stationLog(department: string, repo: string | null, id: string, event: LogEvent, pos?: number): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:pack|station_log", { department, repo, id, event, pos })
    forget("pack:")
  } catch {
    // the log only sharpens the next board
  }
}

/**
 * Records which options were on screen, in slot order (ids only; "" holds the slot of a row with no formula id).
 * Unlike a tap it leaves the board's cache alone: an impression changes nothing the board reads now.
 */
export async function stationShown(department: string, repo: string | null, ids: string[]): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:pack|station_log", { department, repo, id: "", event: "shown", ids })
  } catch {
    // the log only sharpens a later ranker
  }
}

/** Departments that ship a pack in this kun checkout. */
export async function departments(): Promise<string[]> {
  if (!isTauri()) return []
  return invoke<string[]>("plugin:pack|departments")
}

/** Clones the profile's repos into ~/Kun/repos (or fast-forwards them); one event per step. Never pushes. */
export async function syncRepos(onEvent: (event: SyncEvent) => void): Promise<void> {
  if (!isTauri()) return
  const channel = new Channel<SyncEvent>()
  channel.onmessage = onEvent
  return invoke<void>("plugin:pack|sync_repos", { channel })
}

/** The department's health light (its pack's `health.check`); null outside the machine app. */
export async function health(department: string): Promise<Health | null> {
  if (!isTauri()) return null
  return invoke<Health>("plugin:pack|health", { department })
}

/** Grants or renews (true) or ends (false) the lease on one department's light: its event is `liveKey("pack-health", department)://live`. */
export async function healthWatch(on: boolean, department: string): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:pack|health_watch", { on, department })
}

/** Runs the pack's `health.fix`, then the check again. */
export async function healthFix(department: string): Promise<Health | null> {
  if (!isTauri()) return null
  return invoke<Health>("plugin:pack|health_fix", { department })
}

/** Whether kun's data policy opens the private departments to every agent (`pack/policy.rs`). False when it cannot be read. */
export async function dataPolicyOpen(): Promise<boolean> {
  return isTauri() && (await invoke<boolean>("plugin:pack|data_open").catch(() => false))
}
