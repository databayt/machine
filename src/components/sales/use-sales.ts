"use client"

// sales — loads the loop's files once the app is known, and again every minute and after each action; the names come from the CRM at render.
import { useCallback, useEffect, useMemo, useState } from "react"

import { useInMachine } from "../shell/content"
import { salesMe, salesNames, salesState } from "./actions"
import { type Owner, filterMine, idsOf, mineDefault, mineOwnerId, nameMap, ownerForLogin, ownerMap, ownersOf } from "./pure"
import type { Company, Me, SalesState } from "./types"
import { useVisibleInterval } from "@/lib/use-visible-interval"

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
  const [state, setState] = useState<SalesState | null>(null)
  const [failed, setFailed] = useState(false)
  const [companies, setCompanies] = useState<Company[]>([])
  const names = useMemo(() => nameMap(companies), [companies])
  const owners = useMemo(() => ownerMap(companies), [companies])
  // Why the names are missing, said once above the list (rows then never show a record id).
  const [namesError, setNamesError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const s = await salesState()
    setState(s)
    setFailed(s === null)
  }, [])

  useEffect(() => {
    if (inApp) void reload()
  }, [inApp, reload])
  useVisibleInterval(() => void reload(), inApp ? REFRESH_MS : null)

  // One lookup per set of ids; the names are held in memory only, never written anywhere.
  const key = useMemo(() => (state ? idsOf(state).sort().join(",") : ""), [state])
  // A failed lookup is tried again on the next minute's reload, not only when the ids change.
  const retry = namesError ? state : null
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
