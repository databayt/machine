"use client"

// On launch: the chat home (the menu closed) unless the machine is out of order — the doctor's level is
// red (a core step missing) — then Setup; or kun is not on this computer at all — then Install. The verdict is read from the last state and from the doctor
// that runs by itself at launch. Renders nothing.
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { isTauri } from "@tauri-apps/api/core"

import type { Locale } from "@/components/local/config"
import type { GateView } from "./types"

import { launchTarget } from "../install/pure"
import { ownSpace } from "../space/actions"
import { readinessState } from "./actions"

const SEEN = "machine.readiness.launch"

export function LaunchGate({ lang }: { lang: Locale }) {
  const router = useRouter()

  useEffect(() => {
    if (!isTauri() || sessionStorage.getItem(SEEN)) return
    sessionStorage.setItem(SEEN, "1")
    let moved = false
    let off: (() => void) | undefined
    let live = true
    const go = async (path: "install" | "settings") => {
      // Install and the doctor's list prepare a databayt computer: an own space is never pulled there from the chat.
      if (await ownSpace().catch(() => false)) return
      if (moved) return
      // Only from home: a person who already went elsewhere, or whose chat an update opened again, is not pulled away.
      if (window.location.pathname.replace(/\/+$/, "") !== `/${lang}` || new URLSearchParams(window.location.search).has("s")) return
      moved = true
      router.replace(`/${lang}/${path}/`)
    }
    const toSetup = (gate: GateView | null | undefined, unset = false) => {
      // `unset`: the first-run auto setup began, so kun is here; a red doctor sends to Setup too.
      const target = launchTarget({ catalogFound: true, level: unset ? "red" : gate?.level })
      if (target) void go(target)
    }
    // No readiness catalog means kun is not on this computer: the Install screen installs it (machine#39).
    readinessState()
      .then((v) => {
        if (!v) return
        const target = launchTarget({ catalogFound: v.catalogFound, level: v.gate?.level })
        if (target) void go(target)
      })
      .catch(() => null)
    // The launch doctor's verdict (a fresh install has no state until it runs).
    import("@tauri-apps/api/event")
      .then((m) => m.listen<GateView>("readiness:gate", (e) => toSetup(e.payload)))
      .then((f) => (live ? (off = f) : f()))
      .catch(() => {})
    // The first-run auto setup began: show it on Setup (from home only, as above). No time limit:
    // it starts after the doctor, which can take a while on a fresh computer.
    let offAuto: (() => void) | undefined
    import("@tauri-apps/api/event")
      .then((m) => m.listen<{ phase: string }>("readiness:autoheal", (e) => e.payload.phase === "start" && toSetup(null, true)))
      .then((f) => (live ? (offAuto = f) : f()))
      .catch(() => {})
    // Listen for the first minute only: later verdicts show on the Setup dot, they do not move the page.
    const stop = setTimeout(() => off?.(), 60_000)
    return () => {
      live = false
      clearTimeout(stop)
      off?.()
      offAuto?.()
    }
  }, [lang, router])

  return null
}
