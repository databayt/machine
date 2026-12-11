"use client"

// The update check as a hook, apart from the Health page (health/content.tsx) so the launch gate and the bell
// do not pull the page shell and the nav tree into the home's first load.
import { useCallback, useEffect, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"

import { onUpdateFresh } from "@/lib/fresh"

import { updateCheck, updateStatus, type UpdateInfo, type UpdateStatus } from "./actions"

const DAY_MS = 24 * 60 * 60 * 1000

/** Checks for a new version now and every 24 hours while the app is open. */
export function useUpdateCheck() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [checked, setChecked] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const check = useCallback(async () => {
    try {
      setUpdate(await updateCheck())
      setChecked(new Date())
      setError(null)
    } catch (e) {
      setError(String(e))
    }
    // The saved failure and this version, whether or not the check itself worked.
    setStatus(await updateStatus().catch(() => null))
  }, [])
  useEffect(() => {
    if (!isTauri()) return
    void check()
    const id = setInterval(check, DAY_MS)
    const off = onUpdateFresh((info) => {
      setUpdate(info)
      setChecked(new Date())
      setError(null)
      void updateStatus().then(setStatus, () => null)
    })
    return () => {
      clearInterval(id)
      off()
    }
  }, [check])
  return { update, checked, error, status, check }
}

