"use client"

// support — loads the Reports board and reads it again every 30 seconds while the page is visible.
import { useCallback, useEffect, useRef, useState } from "react"

import { useInMachine } from "../shell/content"
import { loadBoard } from "./board-actions"
import { POLL_MS } from "./board-pure"
import type { Board } from "../reports/types"

export function useBoard() {
  const inApp = useInMachine()
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const reload = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      setBoard(await loadBoard())
      setError(null)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      busy.current = false
    }
  }, [])
  useEffect(() => {
    if (!inApp) return
    void reload()
    const tick = () => {
      if (document.visibilityState === "visible") void reload()
    }
    const id = window.setInterval(tick, POLL_MS)
    document.addEventListener("visibilitychange", tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [inApp, reload])
  return { inApp, board, error, reload }
}
