"use client"

// turn — loads what the sources know and hands it to buildTurn. Every source fails to null; the hook never throws.
import { useCallback, useEffect, useRef, useState } from "react"

import { loadTasks } from "../menu/data"
import { hasMachineToken } from "../network/actions"
import { getProfile } from "../profile/actions"
import { readinessState } from "../readiness/actions"
import { salesState } from "../sales/actions"
import { supportState } from "../support/actions"
import { updateCheck } from "../update/actions"
import { buildTurn, type TurnInput, type TurnItem } from "./pure"

export interface Turn {
  greeting: string
  items: TurnItem[]
  more: number
}

/** The "Your turn" block's data; null while loading or outside the app. Reloads when the window regains focus. */
export function useTurn(enabled: boolean, isAr: boolean): Turn | null {
  const [turn, setTurn] = useState<Turn | null>(null)
  const seq = useRef(0)

  // Progressive: the greeting shows as soon as the profile is read; each source adds its items when it answers,
  // so a slow one (the issues board, the setup check) never holds the others back.
  const load = useCallback(async () => {
    const n = ++seq.current
    const profile = await getProfile().catch(() => null)
    if (!profile || n !== seq.current) return
    const depts = profile.departments.map((d) => d.name)
    const input: TurnInput = {
      isAr,
      now: Date.now(),
      login: profile.login || null,
      name: profile.name ?? "",
      depts,
      gate: null,
      cases: null,
      sales: null,
      view: null,
      update: null,
      linked: null,
    }
    const show = () => n === seq.current && setTurn(buildTurn({ ...input, now: Date.now() }))
    show()
    const part = <T,>(p: Promise<T>, put: (v: T) => void) =>
      p.then((v) => {
        put(v)
        show()
      }, () => {})
    void part(readinessState(), (v) => (input.gate = v?.gate ?? null))
    void part(updateCheck(), (v) => (input.update = v))
    void part(hasMachineToken(), (v) => (input.linked = v))
    if (depts.includes("support")) void part(supportState(), (v) => (input.cases = v?.cases.cases ?? null))
    if (depts.includes("sales")) void part(salesState(), (v) => (input.sales = v))
    if (profile.department) void part(loadTasks(profile.department), (v) => (input.view = v))
  }, [isAr])

  useEffect(() => {
    if (!enabled) return
    void load()
    const onFocus = () => void load()
    window.addEventListener("focus", onFocus)
    return () => {
      seq.current++
      window.removeEventListener("focus", onFocus)
    }
  }, [enabled, load])

  return enabled ? turn : null
}
