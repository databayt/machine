"use client"

// accounts — the screen's data: who the entity is, the catalog, and the ledger. The ledger loads twice: at once without
// the CLI probes (instant), then with them (seconds), so the list shows before the probes finish.
import { useCallback, useEffect, useRef, useState } from "react"

import { useInMachine } from "../shell/content"
import { accountsRecipes, accountsStatus, entityGet } from "./actions"
import type { EntityView, RecipeRow, StatusView } from "./types"

export function useAccounts() {
  const inApp = useInMachine()
  const [entity, setEntity] = useState<EntityView | null>(null)
  const [recipes, setRecipes] = useState<RecipeRow[] | null>(null)
  const [status, setStatus] = useState<StatusView | null>(null)
  const [probing, setProbing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const turn = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++turn.current
    const live = () => turn.current === mine
    try {
      const e = await entityGet()
      if (!live()) return
      setEntity(e)
      setError(null)
      if (!e?.complete) return
      const [r, quick] = await Promise.all([accountsRecipes(), accountsStatus(false)])
      if (!live()) return
      setRecipes(r)
      setStatus(quick)
      setProbing(true)
      // The probes are an addition: if they fail the quick list stays.
      const full = await accountsStatus(true).catch(() => null)
      if (live() && full) setStatus(full)
    } catch (e) {
      if (live()) setError(String(e instanceof Error ? e.message : e))
    } finally {
      if (live()) setProbing(false)
    }
  }, [])

  useEffect(() => {
    if (inApp) void reload()
  }, [inApp, reload])

  return { inApp, entity, recipes, status, probing, error, reload, saved: setEntity }
}
