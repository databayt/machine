"use client"

// support — loads the loop's state once the app is known, and again every half minute and after each action.
import { useCallback, useEffect, useState } from "react"

import { useInMachine } from "../shell/content"
import { supportState } from "./actions"
import type { SupportState } from "./types"
import { useVisibleInterval } from "@/lib/use-visible-interval"

const REFRESH_MS = 30_000

export function useSupport() {
  const inApp = useInMachine()
  const [state, setState] = useState<SupportState | null>(null)
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const reload = useCallback(async () => {
    const s = await supportState()
    setState(s)
    setFailed(s === null)
    setNow(Date.now())
  }, [])

  useEffect(() => {
    if (inApp) void reload()
  }, [inApp, reload])
  useVisibleInterval(() => void reload(), inApp ? REFRESH_MS : null)

  return { inApp, state, failed, now, reload }
}
