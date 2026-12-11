"use client"

// The office's shared state: what the fixed mailbox column and the page beside it both need — the
// accounts, every mailbox's folders and counts, the mailbox pill, the column's collapse, full screen,
// and the tick that makes lists and counts ask again. The office layout owns it; pages read it.
import { createContext, useContext } from "react"

import type { Text } from "../messages/config"
import type { AllFolder } from "../messages/route"
import type { FolderCount, MailAccount, MailFolder } from "../messages/types"

/** What the open mail page tells the column: the mailbox the sums narrow to and the folder that is open. */
export interface MailView {
  picked: string | null
  current: AllFolder | null
}

export interface Office {
  inApp: boolean | null
  accounts: MailAccount[] | null
  accountsError: Text | null
  loadAccounts: () => Promise<void>
  connectedList: string[]
  folders: Record<string, MailFolder[]>
  counts: Record<string, FolderCount[]>
  tick: number
  bump: () => void
  /** The mailbox pill: "all" or a box id, remembered. */
  box: string | null
  setBox: (box: string) => void
  setMailView: (v: MailView | null) => void
  /** Collapse the column on `lg`; below it, show the column alone. */
  toggleBoxes: () => void
  /** Below `lg`, the column is the whole screen. */
  mobileBoxes: boolean
  setMobileBoxes: (on: boolean) => void
  full: boolean
  setFull: (fn: (on: boolean) => boolean) => void
}

export const OfficeContext = createContext<Office | null>(null)

export function useOffice(): Office {
  const o = useContext(OfficeContext)
  if (!o) throw new Error("useOffice outside the office layout")
  return o
}
