"use client"

// jobs — loads the list once the app is known, then every minute while the window is visible, and after each action.
import { useCallback, useEffect, useState } from "react"

import { useVisibleInterval } from "@/lib/use-visible-interval"

import { useInMachine } from "../shell/content"
import { jobsList, type JobList } from "./actions"

const REFRESH_MS = 60_000

export function useJobs() {
  const inApp = useInMachine()
  const [list, setList] = useState<JobList | null>(null)
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const reload = useCallback(async () => {
    const l = await jobsList()
    setList(l)
    setFailed(l === null)
    setNow(Date.now())
  }, [])

  useEffect(() => {
    if (inApp) void reload()
  }, [inApp, reload])
  useVisibleInterval(() => void reload(), inApp ? REFRESH_MS : null)

  return { inApp, list, failed, now, reload }
}
