"use client"

// permit — the open questions, one list for the whole app. The running turn claims its own job's; the shell draws the rest.
import { isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import * as React from "react"

import { openAsks } from "./actions"
import { EVENT_ASK, EVENT_DONE } from "./config"
import type { Ask } from "./types"

interface State {
  asks: readonly Ask[]
  claimed: readonly string[]
}

const EMPTY: State = { asks: [], claimed: [] }
let state: State = EMPTY
let started = false
const subs = new Set<() => void>()

function set(next: Partial<State>): void {
  state = { ...state, ...next }
  subs.forEach((fn) => fn())
}

const add = (a: Ask) => {
  if (!state.asks.some((x) => x.id === a.id)) set({ asks: [...state.asks, a] })
}

export const drop = (id: string) => set({ asks: state.asks.filter((x) => x.id !== id) })

/** Listens for as long as the page lives: a question may arrive on any screen. */
function start(): void {
  if (started || !isTauri()) return
  started = true
  void listen<Ask>(EVENT_ASK, (e) => add(e.payload))
  void listen<string>(EVENT_DONE, (e) => drop(e.payload))
  void openAsks().then((all) => all.forEach(add))
}

function subscribe(fn: () => void): () => void {
  subs.add(fn)
  start()
  return () => void subs.delete(fn)
}

const useStore = (): State => React.useSyncExternalStore(subscribe, () => state, () => EMPTY)

/** The questions of one running turn. While it is on screen, nobody else draws them. */
export function useTurnAsks(job: string | null): Ask[] {
  const { asks } = useStore()
  React.useEffect(() => {
    if (!job) return
    set({ claimed: [...state.claimed, job] })
    return () => {
      const i = state.claimed.indexOf(job)
      set({ claimed: state.claimed.filter((_, n) => n !== i) })
    }
  }, [job])
  return asks.filter((a) => a.job === job)
}

/** The questions no turn on screen has claimed. */
export function useOtherAsks(): Ask[] {
  const { asks, claimed } = useStore()
  return asks.filter((a) => !claimed.includes(a.job))
}
