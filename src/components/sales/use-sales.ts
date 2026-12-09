"use client"

// sales — loads the loop's files once the app is known, then Rust reads them every minute while this window holds the lease and
// sends `sales://live` when they changed; after an action the page calls `reload`. The names come from the CRM at render.
import { useEffect, useMemo, useState } from "react"

import { useLive } from "@/lib/use-live"

import { useInMachine } from "../shell/content"
import { salesMe, salesNames, salesState, salesWatch } from "./actions"
import { type Owner, filterMine, mineDefault, mineOwnerId, ownerForLogin, ownerMap, ownersOf } from "./owners"
import { idsOf, nameMap } from "./show"
import type { Company, Me, SalesState } from "./types"

const REFRESH_MS = 60_000
// "Mine" is remembered per machine: on/off, and (when the login names no CRM member) the owner the person said they are.
const MINE_KEY = "kun.sales.mine"
const WHO_KEY = "kun.sales.who"

const saved = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const save = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {}
}

export function useSales() {
  const inApp = useInMachine()
  // `salesState` answers null on a failure, which the page shows as failed: no thrown reason to keep.
  const lv = useLive<SalesState>({ event: "sales://live", load: salesState, watch: salesWatch, renewMs: REFRESH_MS, enabled: inApp === true })
  const { value: state, loaded, reload, now } = lv
  const failed = loaded && state === null
  const [companies, setCompanies] = useState<Company[]>([])
  const names = useMemo(() => nameMap(companies), [companies])
  const owners = useMemo(() => ownerMap(companies), [companies])
  // Why the names are missing, said once above the list (rows then never show a record id).
  const [namesError, setNamesError] = useState<string | null>(null)

  // One lookup per set of ids; the names are held in memory only, never written anywhere.
  const key = useMemo(() => (state ? idsOf(state).sort().join(",") : ""), [state])
  // A failed lookup is tried again on the next minute's tick, not only when the ids change.
  const retry = namesError ? now : null
  useEffect(() => {
    if (!key) return
    let live = true
    salesNames(key.split(","))
      .then((list) => {
        if (!live) return
        setCompanies(list)
        setNamesError(null)
      })
      .catch((e: unknown) => live && setNamesError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [key, retry])

  return { inApp, state, failed, names, owners, companies, namesError, reload }
}

/** "Mine": the toggle, the owner it filters to and, when this login names no CRM member, the list to pick who you are from. */
export function useMine(companies: Company[], owners: Record<string, Owner>, inApp: boolean) {
  const [me, setMe] = useState<Me | null>(null)
  const [on, setOn] = useState<boolean | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => {
    setOn(saved(MINE_KEY) === "on" ? true : saved(MINE_KEY) === "off" ? false : null)
    setPicked(saved(WHO_KEY))
    if (inApp) void salesMe().then(setMe)
  }, [inApp])
  const list = useMemo(() => ownersOf(companies), [companies])
  const ownerId = me ? mineOwnerId(list, me.login, picked) : null
  const active = on ?? mineDefault(me?.teammate ?? false, null)
  const setActive = (v: boolean) => {
    setOn(v)
    save(MINE_KEY, v ? "on" : "off")
  }
  const pick = (id: string) => {
    setPicked(id)
    save(WHO_KEY, id)
  }
  // Mapped by login, or picked: nothing to choose. Otherwise the person says who they are.
  const needsPick = !!me && list.length > 0 && ownerForLogin(list, me.login) === null
  return { active, setActive, ownerId, owners: list, needsPick, pick, picked, filter: <T extends { companyId: string }>(rows: T[]) => (active ? filterMine(rows, owners, ownerId) : rows) }
}
