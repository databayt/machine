"use client"

// sessions — renaming a session in place: the row being edited, its draft, and the Enter / Esc / blur rules.
// Called from SessionsContent at the place its rename state sat, so the hook order is unchanged.
import { useRef, useState, type Dispatch, type SetStateAction } from "react"

import { renameSession } from "./actions"
import type { Session } from "./types"

export function useRename(setConfirm: (id: string | null) => void, setSessions: Dispatch<SetStateAction<Session[] | null>>) {
  // The row being renamed, its draft, and whether the edit already ended (Enter / Esc before the blur).
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null)
  const editDone = useRef(false)

  const startRename = (s: Session) => {
    editDone.current = false
    setConfirm(null)
    setRenaming({ id: s.id, draft: s.title })
  }

  const finishRename = async (s: Session, save: boolean) => {
    if (editDone.current) return
    editDone.current = true
    const draft = (renaming?.draft ?? "").trim()
    setRenaming(null)
    if (!save || draft.length < 1 || draft.length > 120 || draft === s.title) return
    const next = await renameSession(s.id, draft).catch(() => null)
    if (next) setSessions((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, title: next.title } : x)))
  }

  return { renaming, setRenaming, startRename, finishRename }
}
