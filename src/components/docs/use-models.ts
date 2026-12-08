"use client"

// docs/use-models — what the app is set to now, for the guide's model lines: the stored settings, who the chat sends to (and the model /model
// fixed for it) and read-aloud. Read once for the whole page; a panel asks for another read while it is open. Nothing is written here.
import { createContext, use, useCallback, useEffect, useState } from "react"

import { readPick, readTarget } from "../chat/target-pure"
import { useReadAloud } from "../menu/use-read-aloud"
import { loadSettings } from "../settings/actions"
import { DEFAULTS, type Live } from "./models"

export const ModelsContext = createContext<{ live: Live; refresh: () => void }>({ live: DEFAULTS, refresh: () => {} })
export const useModels = () => use(ModelsContext)

export function useLiveModels(): { live: Live; refresh: () => void } {
  const [live, setLive] = useState<Omit<Live, "aloud">>(DEFAULTS)
  const [aloud] = useReadAloud()
  const refresh = useCallback(() => {
    const target = readTarget()
    const chat = { target, pick: readPick(target) }
    setLive((l) => ({ ...l, ...chat }))
    loadSettings()
      .then((s) => s && setLive({ ...chat, front: s.front ?? "haiku", policy: s.model_policy, fallback: s.fallback }))
      .catch(() => {})
  }, [])
  useEffect(() => {
    refresh()
    window.addEventListener("kun:chat-target", refresh)
    return () => window.removeEventListener("kun:chat-target", refresh)
  }, [refresh])
  return { live: { ...live, aloud }, refresh }
}
