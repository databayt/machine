"use client"

// machines — the one hook behind the page: the team from kun, this machine's settings and donor
// state, and my pool jobs. Each loads once; Rust then reads again while this window holds a lease (the team every 30 s, the
// pool every 30 s, and every 5 s while a job of mine is moving) and sends a value only when it changed. The pool is also read
// at once when the network plugin says a message arrived (kun writes one when a job of mine finishes).
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { onTeamFresh } from "@/lib/fresh"

import { getTeam, hasMachineToken, registerMachine, teamWatch } from "../network/actions"
import type { MachineStatus, TeamResponse } from "../network/types"
import { poolJobs, poolStatus, poolWatch, type DonorStatus, type PoolList } from "../pool/actions"
import { readinessFix } from "../readiness/actions"
import { getProfile } from "../profile/actions"
import { loadSettings, saveSettings } from "../settings/actions"
import type { Settings, ShareSettings } from "../settings/types"
import { useInMachine } from "../shell/content"
import { useTerminalFix } from "../terminal/use-fix"
import { derive, failureOf, registerCodeOf, type Failure, type RegisterCode } from "./format"
import { useLease, useLive } from "@/lib/use-live"

export interface Me {
  login: string
  name: string
  os: string
}

const SLOW = 30_000
const FAST = 5_000

// The last answers, kept for the life of the page so coming back paints the list on the first frame.
let lastMachines: MachineStatus[] | null = null
let lastMe: Me | null = null
let lastSettings: Settings | null = null

export function useMachines() {
  const inApp = useInMachine()
  const openFix = useTerminalFix()
  const [machines, setMachines] = useState<MachineStatus[] | null>(lastMachines)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [registering, setRegistering] = useState(false)
  const [registerError, setRegisterError] = useState<RegisterCode | "other" | null>(null)
  const [signInOpened, setSignInOpened] = useState(false)
  const [me, setMe] = useState<Me | null>(lastMe)
  const [settings, setSettings] = useState<Settings | null>(lastSettings)
  const [donor, setDonor] = useState<DonorStatus | null>(null)
  const [jobs, setJobs] = useState<PoolList | null>(null)
  /** Ids of my jobs that turned done since the page opened and were not dismissed. */
  const [finished, setFinished] = useState<string[]>([])
  const seen = useRef<Map<string, string>>(new Map())

  /** Keeps a list that is already shown: only a newer answer replaces it, a failure never empties it. */
  const show = useCallback((list: MachineStatus[]) => {
    lastMachines = list
    setMachines(list)
    setFailure(null)
  }, [])

  /** The first read of the team (and every `reload`): says why when nothing can be shown; null leaves the list as it is. */
  const readTeam = useCallback(async (): Promise<TeamResponse | null> => {
    try {
      const answer = await getTeam()
      if (answer) return answer
    } catch (e) {
      if (lastMachines) return null
      // Nothing to show: say why (no token yet, a refused token, or no connection).
      const has = await hasMachineToken().catch(() => null)
      if (!lastMachines) setFailure(failureOf(String(e), has))
      return null
    }
    if (!lastMachines) setFailure(failureOf(null, await hasMachineToken().catch(() => null)))
    return null
  }, [])
  const team = useLive<TeamResponse>({ event: "team://live", load: readTeam, watch: teamWatch, renewMs: SLOW, enabled: inApp === true })
  const teamNow = team.now
  useEffect(() => {
    if (team.value) show(team.value.machines)
  }, [team.value, show])
  const loadTeam = team.reload

  /** My jobs and the donor state, as one value; a read that fails leaves its half null. */
  const readMine = useCallback(async () => {
    const [jobs, status] = await Promise.all([poolJobs().catch(() => null), poolStatus().catch(() => null)])
    return { jobs, status }
  }, [])
  const pool = useLive<{ jobs: PoolList | null; status: DonorStatus | null }>({ event: "pool://live", load: readMine, watch: (on) => poolWatch(on, false), renewMs: SLOW, enabled: inApp === true })
  useEffect(() => {
    const { jobs: list, status } = pool.value ?? {}
    if (list) {
      const news: string[] = []
      for (const j of list.mine) {
        const before = seen.current.get(j.id)
        if (before && before !== "done" && j.status === "done") news.push(j.id)
        seen.current.set(j.id, j.status)
      }
      if (news.length) setFinished((f) => [...new Set([...f, ...news])])
      setJobs(list)
    }
    if (status) setDonor(status)
  }, [pool.value])
  const loadMine = pool.reload

  const loadSelf = useCallback(async () => {
    const [p, s] = await Promise.all([getProfile().catch(() => null), loadSettings().catch(() => null)])
    if (s) {
      lastSettings = s
      setSettings(s)
    }
    if (p) {
      lastMe = { login: s?.login || p.login, name: p.name, os: p.os }
      setMe(lastMe)
    }
  }, [])

  useEffect(() => {
    if (inApp) void loadSelf()
  }, [inApp, loadSelf])

  // While a job of mine moves, or the donor runs, the pool is read every 5 s: a second, faster lease on the same event.
  const moving = jobs?.mine.some((j) => j.status === "uploading" || j.status === "queued" || j.status === "running") ?? false
  useLease((on) => poolWatch(on, true), FAST, inApp === true && (moving || donor?.state === "running"))

  useEffect(() => {
    if (!inApp) return
    let off: (() => void) | undefined
    let live = true
    import("@tauri-apps/api/event")
      .then((m) => m.listen("network:unread", () => void loadMine()))
      .then((f) => (live ? (off = f) : f()))
      .catch(() => {})
    return () => {
      live = false
      off?.()
    }
  }, [inApp, loadMine])

  useEffect(() => (inApp ? onTeamFresh((t) => show(t.machines)) : undefined), [inApp, show])

  /** The team, with this machine added when kun has not heard from it yet. */
  const all = useMemo<MachineStatus[] | null>(() => {
    if (!machines) return null
    // A snapshot can be old: online is the flag AND a recent last-seen time; then online first.
    const list = derive(machines, teamNow)
    if (!me || list.some((m) => m.login === me.login)) return list
    const self: MachineStatus = {
      login: me.login, name: me.name || me.login, os: me.os, departments: [], lastSeenAt: null, healthOk: null, currentTask: null,
      resources: null, share: settings?.share ?? null, online: true, readinessPercent: null, gate: null,
    }
    return [self, ...list]
  }, [machines, me, settings, teamNow])

  /** Registers this machine through GitHub, then reads the team again. */
  const register = useCallback(async () => {
    setRegistering(true)
    setRegisterError(null)
    try {
      await registerMachine()
      await Promise.all([loadTeam(), loadSelf()])
    } catch (e) {
      setRegisterError(registerCodeOf(e))
    } finally {
      setRegistering(false)
    }
  }, [loadTeam, loadSelf])

  /** Opens the GitHub sign-in (kun's own `gh.auth` readiness step), then the person registers. */
  const signIn = useCallback(async () => {
    setRegisterError(null)
    try {
      const out = await readinessFix("gh.auth")
      if (out.command) await openFix("fix", "gh.auth")
      if (out.ok) setSignInOpened(true)
      else setRegisterError("other")
    } catch {
      setRegisterError("other")
    }
  }, [openFix])

  /** Saves the pool opt-in and refreshes the donor state. */
  const saveShare = useCallback(
    async (share: ShareSettings) => {
      const now = settings ?? (await loadSettings())
      if (!now) return
      const saved = await saveSettings({ ...now, share })
      setSettings(saved)
      await loadMine()
    },
    [settings, loadMine],
  )

  return {
    inApp, machines: all, failure, registering, registerError, register, signIn, signInOpened, me, settings, donor, jobs, finished,
    dismiss: () => setFinished([]),
    reload: () => Promise.all([loadTeam(), loadMine()]).then(() => undefined),
    reloadJobs: loadMine,
    saveShare,
  }
}
