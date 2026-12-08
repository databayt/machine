"use client"

// social — the asks for a draft that have no answer yet: each is read every few seconds while a tab that shows them is open;
// an answered one leaves the list and `onAnswered` runs, a failed one is said in words.
import { useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { socialDraftRead } from "./actions"
import { copy } from "./config"
import { settled } from "./pure"
import type { Social } from "./use-social"

const POLL_MS = 4000

export function usePending(s: Social, isAr: boolean, onAnswered: () => void): string | null {
  const t = tr(isAr)
  const [failed, setFailed] = useState<string | null>(null)
  const busy = useRef(false)
  const poll = async () => {
    if (busy.current) return
    busy.current = true
    try {
      let answered = false
      for (const p of s.pending) {
        const read = await socialDraftRead(p.id).catch(() => null)
        if (!read || !settled(read.status)) continue
        s.dropPending(p.id)
        if (read.status === "answered") answered = true
        else setFailed(read.note || t(copy.failedDraft))
      }
      if (answered) onAnswered()
    } finally {
      busy.current = false
    }
  }
  useVisibleInterval(() => void poll(), s.pending.length ? POLL_MS : null, { immediate: true })
  return failed
}
