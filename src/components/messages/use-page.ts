"use client"

// The messages page's two small hooks: the accounts it reads (with why they could not be read), and Esc leaving full screen.
import { useCallback, useEffect, useState } from "react"

import { mailAccounts } from "./actions"
import type { Text } from "./config"
import { getAccounts, putAccounts } from "./memo"
import { escLeavesFull } from "./route"
import type { MailAccount } from "./types"
import { errorText } from "./words"

/** The mailboxes: the memo's copy at once, then a fresh read once the page is inside the app. */
export function useAccounts(inApp: boolean | null) {
  const [accounts, setAccounts] = useState<MailAccount[] | null>(getAccounts)
  // Why the accounts could not be read (null: they were, or not yet); the empty lists say it instead of staying blank.
  const [accountsError, setAccountsError] = useState<Text | null>(null)
  const loadAccounts = useCallback(
    () =>
      mailAccounts()
        .then((a) => {
          putAccounts(a)
          setAccounts(a)
          setAccountsError(null)
        })
        .catch((e) => {
          setAccountsError(errorText(e))
          setAccounts([])
        }),
    [],
  )
  useEffect(() => {
    if (inApp) void loadAccounts()
  }, [inApp, loadAccounts])
  return { accounts, accountsError, loadAccounts }
}

/** Esc leaves full screen, unless a menu, popover or dialog already took it. It listens first (capture) and
 *  marks the key handled, so the shell's own Esc (back to Home) does not also fire. */
export function useEscLeavesFull(full: boolean, leave: () => void): void {
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => {
      const overlay = !!document.querySelector('[data-radix-popper-content-wrapper], [role="dialog"], [role="menu"]')
      if (!escLeavesFull(e, overlay)) return
      e.preventDefault()
      leave()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full])
}
