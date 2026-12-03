"use client"

// memory — loads the proposals once the app is known, and again every half minute and after each decision.
import { useCallback, useEffect, useState } from "react"

import { useInMachine } from "../shell/content"
import { listProposals } from "./actions"
import type { BrainProposal } from "./types"

const REFRESH_MS = 30_000

export function useMemory() {
  const inApp = useInMachine()
  const [list, setList] = useState<BrainProposal[] | null>(null)
  const [failed, setFailed] = useState(false)

  const reload = useCallback(async () => {
    const l = await listProposals()
    setList(l)
    setFailed(l === null)
  }, [])

  useEffect(() => {
    if (!inApp) return
    void reload()
    const t = setInterval(() => void reload(), REFRESH_MS)
    return () => clearInterval(t)
  }, [inApp, reload])

  return { inApp, list, failed, reload }
}
