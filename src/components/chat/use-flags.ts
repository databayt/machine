"use client"

// chat — the settings the chat reads by itself: the questions before a run, the company context of a new chat, the door, and the one request.
import { type MutableRefObject, useEffect, useRef } from "react"

import { loadSettings } from "../settings/actions"
import { dataPolicyOpen } from "../pack/actions"
import { setPolicyOpen } from "./private-pure"
import { flagsFrom } from "./start-pure"

export interface Flags {
  askFirst: boolean
  aware: boolean
  /** The chat door (front/talk.rs). */
  door: boolean
  /** Every control shapes one request, read once, in the standard form (gate/reader.rs, gate/standard.rs). */
  oneRequest: boolean
}

/** `askFirst` is read fresh at each start (true when it cannot be read); the others are kept fresh when the window comes back. */
export function useFlags(inApp: boolean): { flags: MutableRefObject<Flags>; readAskFirst: () => Promise<boolean> } {
  const flags = useRef<Flags>({ askFirst: true, aware: true, door: false, oneRequest: false })
  const read = async () => {
    const s = (await loadSettings()) as unknown as { askFirst?: boolean; aware?: boolean; door?: boolean; oneRequest?: boolean } | null
    if (s) flags.current = flagsFrom(s)
    setPolicyOpen(await dataPolicyOpen())
    return s
  }
  useEffect(() => {
    if (!inApp) return
    const again = () => {
      if (document.visibilityState !== "hidden") void read().catch(() => {})
    }
    // The first read never waits for the window: an app that comes up hidden after an update has its settings too.
    void read().catch(() => {})
    window.addEventListener("focus", again)
    document.addEventListener("visibilitychange", again)
    return () => {
      window.removeEventListener("focus", again)
      document.removeEventListener("visibilitychange", again)
    }
  }, [inApp])
  const readAskFirst = async () => {
    try {
      await read()
      return flags.current.askFirst
    } catch {
      return true
    }
  }
  return { flags, readAskFirst }
}
