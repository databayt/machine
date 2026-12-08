"use client"

// chat — the readiness of the agents and seats, one read shared by every list and line that needs it. Asked once when the
// first one mounts; read again when Rust says a state changed (`chat://ready`) and when /status opens (fresh).
import { useSyncExternalStore } from "react"

import { isTauri } from "@tauri-apps/api/core"

import { readyTargets } from "./actions"
import { PENDING, readySet, type ReadyState } from "./ready-pure"
import { setReadiness } from "./target-pure"

let state: ReadyState = PENDING
const subs = new Set<() => void>()
let started = false
let seq = 0

function publish(next: ReadyState) {
  state = next
  setReadiness(readySet(next))
  for (const f of subs) f()
}

/** Reads again (fresh: Rust asks the sites instead of answering from memory). A failure means the command does not exist: today's lists. */
export async function refreshReady(fresh = false): Promise<ReadyState> {
  const n = ++seq
  try {
    const list = await readyTargets(fresh)
    if (n === seq) publish({ kind: "ok", list })
  } catch {
    if (n === seq) publish({ kind: "missing" })
  }
  return state
}

async function start() {
  if (started || !isTauri()) return
  started = true
  void refreshReady()
  const { listen } = await import("@tauri-apps/api/event")
  void listen("chat://ready", () => void refreshReady()).catch(() => {})
}

const subscribe = (f: () => void) => {
  subs.add(f)
  void start()
  return () => void subs.delete(f)
}

/** The shared state; outside the app it is "missing" (nothing to hide), so a browser keeps today's lists. */
export function useReady(): ReadyState {
  return useSyncExternalStore(subscribe, () => (isTauri() ? state : MISSING), () => MISSING)
}

const MISSING: ReadyState = { kind: "missing" }
