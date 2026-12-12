"use client"

// The two small readers the Issues view follows: how many things wait on this person, and the lane's repository.
import { useCallback, useEffect, useRef, useState } from "react"

import { useVisibleInterval } from "@/lib/use-visible-interval"
import { loadNeeds } from "../needs/actions"
import { REFRESH_MS } from "../needs/config"
import { loadSettings } from "../settings/actions"
import { DEPT_EVENT } from "./config"

/** How many things wait on this person; refreshed every minute while visible and again when the dialog closes. */
export function useNeedsCount(on: boolean, dialogOpen: boolean): number {
  const [count, setCount] = useState(0)
  const busy = useRef(false)
  const read = useCallback(async () => {
    if (!on || busy.current) return
    busy.current = true
    try {
      setCount((await loadNeeds())?.rows.length ?? 0)
    } catch {
      // keep the last count
    } finally {
      busy.current = false
    }
  }, [on])
  useEffect(() => {
    if (!dialogOpen) void read()
  }, [read, dialogOpen])
  useVisibleInterval(() => void read(), on && !dialogOpen ? REFRESH_MS : null)
  return count
}

const REPO_POLL_MS = 3000

/** `settings.repo_by_department[dept]` ("" for none); null until read. Re-read on focus, on a department change and while visible. */
export function useLaneRepo(dept: string, on: boolean): string | null {
  const [read, setRead] = useState<{ dept: string; repo: string } | null>(null)
  const check = useCallback(() => {
    if (!on || !dept) return
    loadSettings()
      .then((s) => setRead((r) => {
        const repo = s?.repo_by_department?.[dept] ?? ""
        return r && r.dept === dept && r.repo === repo ? r : { dept, repo }
      }))
      .catch(() => {})
  }, [on, dept])
  useEffect(() => {
    check()
    window.addEventListener("focus", check)
    window.addEventListener(DEPT_EVENT, check)
    return () => {
      window.removeEventListener("focus", check)
      window.removeEventListener(DEPT_EVENT, check)
    }
  }, [check])
  useVisibleInterval(check, on && dept ? REPO_POLL_MS : null)
  return read && read.dept === dept ? read.repo : null
}
