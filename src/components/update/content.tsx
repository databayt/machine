"use client"

import { useCallback, useEffect, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"

import { updateCheck, type UpdateInfo } from "./actions"

const DAY_MS = 24 * 60 * 60 * 1000

/** Checks for a new version now and every 24 hours while the app is open. */
export function useUpdateCheck() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [checked, setChecked] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const check = useCallback(async () => {
    try {
      setUpdate(await updateCheck())
      setChecked(new Date())
      setError(null)
    } catch (e) {
      setError(String(e))
    }
  }, [])
  useEffect(() => {
    if (!isTauri()) return
    void check()
    const id = setInterval(check, DAY_MS)
    return () => clearInterval(id)
  }, [check])
  return { update, checked, error, check }
}
