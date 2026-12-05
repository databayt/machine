// readiness — the TS face of rust.rs (Tauri IPC). Outside the machine app every read is empty and
// every write throws: there is no computer to configure.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import { forget, shared } from "@/lib/once"

import type { Event as DriverEvent } from "../driver/types"
import type { ConfigInput, Rect } from "../web/types"
import type {
  AgentToolRow,
  CardHealth,
  FixOutcome,
  GateView,
  Handoff,
  Mode,
  ReadinessView,
  RunEvent,
  RunSummary,
  StepNote,
  TaskStatus,
  UninstallOutcome,
} from "./types"

export type {
  AgentToolRow,
  CardHealth,
  ConfigInput,
  FixOutcome,
  GateView,
  Handoff,
  Mode,
  ReadinessView,
  RunEvent,
  RunSummary,
  StepNote,
  TaskStatus,
  UninstallOutcome,
}

function need() {
  if (!isTauri()) throw new Error("readiness needs the machine app")
}

function stream<T>(onEvent?: (e: T) => void) {
  const channel = new Channel<T>()
  channel.onmessage = (e) => onEvent?.(e)
  return channel
}

/** Every write below changes what `readiness_state` reads: drop its cached answer when the call settles. */
const touched = <T>(p: Promise<T>): Promise<T> => p.finally(() => forget("readiness:"))

/** The catalog's steps for this computer with where each stands; null outside the app. */
export async function readinessState(): Promise<ReadinessView | null> {
  if (!isTauri()) return null
  return shared("readiness:state", 2_000, () => invoke<ReadinessView>("plugin:readiness|readiness_state"))
}

/** Runs kun's provision script in `mode`; events stream to `onEvent`. One run at a time. */
export async function readinessRun(mode: Mode, onEvent?: (e: RunEvent) => void, only?: string[]): Promise<RunSummary> {
  need()
  return touched(invoke<RunSummary>("plugin:readiness|readiness_run", { mode, only: only ?? null, channel: stream(onEvent) }))
}

/** The doctor: re-checks only the gate steps for this person's departments; returns the verdict. One run at a time. */
export async function readinessDoctor(onEvent?: (e: RunEvent) => void): Promise<GateView> {
  need()
  return touched(invoke<GateView>("plugin:readiness|readiness_doctor", { channel: stream(onEvent) }))
}

/** Runs the automatic fixes for the failing gate steps; steps only a person can do stay failing. */
export async function readinessDoctorFix(onEvent?: (e: RunEvent) => void): Promise<GateView> {
  need()
  return touched(invoke<GateView>("plugin:readiness|readiness_doctor_fix", { channel: stream(onEvent) }))
}

export async function readinessCancel(): Promise<boolean> {
  need()
  return invoke<boolean>("plugin:readiness|readiness_cancel")
}

/** Does what the step's fix kind says (auto, terminal, link, request). */
export async function readinessFix(id: string, onEvent?: (e: RunEvent) => void): Promise<FixOutcome> {
  need()
  return touched(invoke<FixOutcome>("plugin:readiness|readiness_fix", { id, channel: stream(onEvent) }))
}

/** The person read a read-and-confirm step and says it is done; kun's probe then reads the confirmation. */
export async function readinessAck(id: string): Promise<void> {
  need()
  return touched(invoke<void>("plugin:readiness|readiness_ack", { id }))
}

/** Removes these steps with kun's runner; events stream to `onEvent`. Terminal and keystone uninstalls come back as `handoff`, never run. */
export async function readinessUninstall(ids: string[], onEvent?: (e: RunEvent) => void): Promise<UninstallOutcome> {
  need()
  return touched(invoke<UninstallOutcome>("plugin:readiness|readiness_uninstall", { ids, channel: stream(onEvent) }))
}

/**
 * Opens Terminal on one handoff; the command is read from kun's catalog, never sent from here.
 * Resolves `null` when a terminal window opened, else the command to run in the app's Terminal tab.
 */
export async function readinessUninstallTerminal(id: string): Promise<string | null> {
  need()
  return invoke<string | null>("plugin:readiness|readiness_uninstall_terminal", { id })
}

/** Starts Claude in the kun folder with the provision skill for these steps. */
export async function healWithAgent(ids: string[], onEvent?: (e: DriverEvent) => void): Promise<void> {
  need()
  return invoke<void>("plugin:readiness|heal_with_agent", { ids, channel: stream(onEvent) })
}

export async function agentsTools(): Promise<AgentToolRow[]> {
  if (!isTauri()) return []
  return invoke<AgentToolRow[]>("plugin:readiness|readiness_agents_tools")
}

/** Opens the keystone installer in a terminal (the line is fixed in Rust). Resolves with where it ended up; `command` is set when the person runs it in the Terminal tab. */
export async function readinessBootstrap(): Promise<FixOutcome> {
  need()
  return touched(invoke<FixOutcome>("plugin:readiness|readiness_bootstrap"))
}

/** The installer one-liner for this computer's OS, to show and copy; empty outside the app. */
export async function readinessBootstrapLine(): Promise<string> {
  if (!isTauri()) return ""
  return invoke<string>("plugin:readiness|readiness_bootstrap_line")
}

// ----------------------------------------------------------------------------- the concierge (Setup's "Your turn" card)

/**
 * Opens one of a step's sign-in pages inside the app, parked and hidden. With no `task` the step's own plain page
 * opens. Resolves with the id the page is known by (pass it to the calls below). The address is kun's, never ours.
 */
export async function conciergeTaskOpen(step: string, task: string | null): Promise<string> {
  need()
  return invoke<string>("plugin:readiness|concierge_task_open", { step, task })
}

/** Reads the page, lets its adapter make the next move, and (key tasks) files the key it hands over; never returns a key. */
export async function conciergeTaskPoll(task: string): Promise<TaskStatus> {
  need()
  return invoke<TaskStatus>("plugin:readiness|concierge_task_poll", { task })
}

/** Lays the page over `rect` (window pixels). */
export async function conciergeTaskPlace(task: string, rect: Rect): Promise<void> {
  if (isTauri()) await invoke("plugin:readiness|concierge_task_place", { task, rect })
}

/** Closes the page; its login stays on this computer. */
export async function conciergeTaskClose(task: string): Promise<void> {
  if (isTauri()) await invoke("plugin:readiness|concierge_task_close", { task })
}

/** Opens the step's own link outside the app (a page, or the OS settings pane its deeplink names). */
export async function conciergeOpen(step: string): Promise<void> {
  need()
  return invoke<void>("plugin:readiness|concierge_open", { step })
}

/** How ready each launcher lane and web seat is, from the latest state alone (no probe runs); empty outside the app. */
export async function readinessCards(): Promise<CardHealth[]> {
  if (!isTauri()) return []
  return invoke<CardHealth[]>("plugin:readiness|readiness_cards")
}

/** What a seat's config step is given: the compiled instructions and their marker (rejects when not compiled yet). */
export async function conciergeTaskInput(stepId: string): Promise<ConfigInput> {
  need()
  return invoke<ConfigInput>("plugin:readiness|concierge_task_input", { stepId })
}
