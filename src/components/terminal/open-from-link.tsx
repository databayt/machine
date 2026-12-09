"use client"

// terminal — the one way in from another page: the address names a lane and a saved conversation, and a new tab opens on it.
import { useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { safeOrigin } from "./pure"

/**
 * The one way in from another page: `/<lang>/terminal/?open=<lane>&context=<path>` opens a new tab on that
 * lane, whose agent reads the saved conversation first. It happens once: the parameters (and `from`, the chat it
 * came from, kept as the terminal's origin, and `task`, the issue it is about) are taken off the address straight away, so a reload (or Back) does not open it again. Rust re-checks both: the lane
 * must take an opening prompt, and the path must be a file in the app's handoff folder.
 */
export function OpenFromLink({ lang, onOpen }: { lang: Locale; onOpen: (lane: string, context: string, origin?: string, task?: string) => void }) {
  const router = useRouter()
  const params = useSearchParams()
  const lane = params.get("open")
  const context = params.get("context")
  const from = params.get("from")
  const task = params.get("task")
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (!lane || !context) return
    // React runs effects twice in development: the same link is opened once.
    const key = `${lane}\n${context}\n${from ?? ""}\n${task ?? ""}`
    if (seen.current === key) return
    seen.current = key
    router.replace(`/${lang}/terminal/`)
    onOpen(lane, context, safeOrigin(from), safeOrigin(task))
  }, [lane, context, from, task, lang, router, onOpen])
  return null
}
