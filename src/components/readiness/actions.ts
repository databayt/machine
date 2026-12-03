// readiness — the TS face of rust.rs (Tauri IPC). Outside the machine app every read is empty and
// every write throws: there is no computer to configure.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import type { Event as DriverEvent } from "../driver/types"
import type {
  AgentToolRow,
  FixOutcome,
  GateView,
  Handoff,
  Mode,
  ReadinessView,
  RunEvent,
  RunSummary,
  StepNote,
  UninstallOutcome,
} from "./types"

export type {
  AgentToolRow,
  FixOutcome,
  GateView,
  Handoff,
  Mode,
  ReadinessView,
  RunEvent,
  RunSummary,
  StepNote,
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

/** The catalog's steps for this computer with where each stands; null outside the app. */
export async function readinessState(): Promise<ReadinessView | null> {
  if (!isTauri()) return null
  return invoke<ReadinessView>("plugin:readiness|readiness_state")
}

/** Runs kun's provision script in `mode`; events stream to `onEvent`. One run at a time. */
export async function readinessRun(mode: Mode, onEvent?: (e: RunEvent) => void, only?: string[]): Promise<RunSummary> {
  need()
  return invoke<RunSummary>("plugin:readiness|readiness_run", { mode, only: only ?? null, channel: stream(onEvent) })
}

/** The doctor: re-checks only the gate steps for this person's departments; returns the verdict. One run at a time. */
export async function readinessDoctor(onEvent?: (e: RunEvent) => void): Promise<GateView> {
  need()
  return invoke<GateView>("plugin:readiness|readiness_doctor", { channel: stream(onEvent) })
}

/** Runs the automatic fixes for the failing gate steps; steps only a person can do stay failing. */
export async function readinessDoctorFix(onEvent?: (e: RunEvent) => void): Promise<GateView> {
  need()
  return invoke<GateView>("plugin:readiness|readiness_doctor_fix", { channel: stream(onEvent) })
}

export async function readinessCancel(): Promise<boolean> {
  need()
  return invoke<boolean>("plugin:readiness|readiness_cancel")
}

/** Does what the step's fix kind says (auto, terminal, link, request). */
export async function readinessFix(id: string, onEvent?: (e: RunEvent) => void): Promise<FixOutcome> {
  need()
  return invoke<FixOutcome>("plugin:readiness|readiness_fix", { id, channel: stream(onEvent) })
}

/** The person read a read-and-confirm step and says it is done; kun's probe then reads the confirmation. */
export async function readinessAck(id: string): Promise<void> {
  need()
  return invoke<void>("plugin:readiness|readiness_ack", { id })
}

/** Removes these steps with kun's runner; events stream to `onEvent`. Terminal and keystone uninstalls come back as `handoff`, never run. */
export async function readinessUninstall(ids: string[], onEvent?: (e: RunEvent) => void): Promise<UninstallOutcome> {
  need()
  return invoke<UninstallOutcome>("plugin:readiness|readiness_uninstall", { ids, channel: stream(onEvent) })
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
  return invoke<FixOutcome>("plugin:readiness|readiness_bootstrap")
}

/** The installer one-liner for this computer's OS, to show and copy; empty outside the app. */
export async function readinessBootstrapLine(): Promise<string> {
  if (!isTauri()) return ""
  return invoke<string>("plugin:readiness|readiness_bootstrap_line")
}
