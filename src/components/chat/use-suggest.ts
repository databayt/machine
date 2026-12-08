"use client"

// chat — asks for the grey next message once a reply has ended, and forgets it when the chat moves on.
import { useCallback, useEffect, useRef, useState } from "react"

import { gatePool } from "../gate/actions"
import { suggest } from "./actions"
import type { Message } from "./message"
import { askNow, cleanSuggestion, conversationOf, suggestable } from "./suggest-pure"

/** Replies in a row whose suggestion was not used; it lasts until the app closes. */
let unused = 0

/**
 * `ended` counts the runs that ended well: a change asks once, for the turn that just ended. `off` is a chat that gets none
 * (a CRM record is in it, or a film stage). An answer belongs to its turn: after the next send, or in another chat, it does not show.
 */
export function useSuggest({ ended, messages, busy, off, dept }: { ended: number; messages: Message[]; busy: boolean; off: boolean; dept: string }) {
  const [found, setFound] = useState<{ key: string; text: string } | null>(null)
  const key = `${ended}.${messages.filter((m) => m.role === "user" && !m.command).length}`
  const now = useRef({ messages, off, dept, key })
  now.current = { messages, off, dept, key }
  /** The ended run already asked about: an effect that runs again never asks twice. */
  const askedFor = useRef(0)

  useEffect(() => {
    if (askedFor.current === ended) return
    askedFor.current = ended
    const { messages: all, off: none, dept: where, key: mine } = now.current
    if (none || !suggestable(all.findLast((m) => !m.result && !m.command))) return
    if (!askNow(unused)) {
      unused++
      return
    }
    void (async () => {
      const pool = where ? await gatePool("", where, 40) : []
      const usual = pool.filter((p) => p.kind === "prompt" && p.count > 1).map((p) => p.text)
      const text = cleanSuggestion(await suggest(conversationOf(all, usual)), all)
      if (!text || mine !== now.current.key) return
      unused++
      setFound({ key: mine, text })
    })()
  }, [ended])

  const used = useCallback(() => {
    unused = 0
  }, [])
  return { next: found && found.key === key && !busy && !off && messages.length > 0 ? found.text : null, used }
}
