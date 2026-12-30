"use client"

// space — the TS face of mod.rs (IPC to the local Rust plugin).
import { useEffect, useState } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"

import { shared } from "@/lib/once"
import type { Space } from "./types"

/** Whether this Kun works for someone other than databayt. It changes only with a restart, so one read serves the session. */
export async function ownSpace(): Promise<boolean> {
  if (!isTauri()) return false
  return shared("space-own", 3_600_000, () => invoke<boolean>("plugin:space|own"))
}

/** [`ownSpace`] for a component; null until it is known. */
export function useOwnSpace(): boolean | null {
  const [own, setOwn] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    ownSpace().then((v) => live && setOwn(v), () => live && setOwn(false))
    return () => {
      live = false
    }
  }, [])
  return own
}

/** What the person wrote, also while the space is off. Rejects with `damaged` when it cannot be read. */
export const loadSpace = (): Promise<Space | null> => (isTauri() ? invoke<Space | null>("plugin:space|load") : Promise.resolve(null))

/** Rust checks it and answers with what was stored; rejects with a code of `problems`. */
export const saveSpace = (space: Space): Promise<Space> => invoke<Space>("plugin:space|save", { space })

export const pickFolder = (): Promise<string | null> => invoke<string | null>("plugin:space|pick_folder")

/** Asks where, and writes the file there; false when the person cancelled. */
export const exportSpace = (text: string): Promise<boolean> => invoke<boolean>("plugin:space|export", { text })

export const restartKun = (): Promise<void> => invoke<void>("plugin:space|restart")
