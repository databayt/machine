"use client"

// mail — the folders of one mailbox, for the sidebar (the page keeps its own copy for the reader). Null
// while loading and outside the app; INBOX alone when the mailbox is not connected or the server fails.
import { useEffect, useState } from "react"

import { mailFolders } from "./actions"
import type { MailFolder } from "./types"

const INBOX_ONLY: MailFolder[] = [{ name: "INBOX", label: "INBOX", role: "inbox" }]

export function useMailFolders(address: string | null): MailFolder[] | null {
  const [folders, setFolders] = useState<{ address: string; list: MailFolder[] } | null>(null)
  useEffect(() => {
    if (!address) return
    let live = true
    mailFolders(address)
      .then((f) => live && setFolders({ address, list: f.length ? f : INBOX_ONLY }))
      .catch(() => live && setFolders({ address, list: INBOX_ONLY }))
    return () => {
      live = false
    }
  }, [address])
  return address && folders?.address === address ? folders.list : null
}
