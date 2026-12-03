"use client"

// On launch: the chat home (the menu closed) unless the machine is out of order — the doctor's level is
// red (a core step missing), or kun is not on this computer at all — then Setup. The verdict is read from the last state and from the doctor
// that runs by itself at launch. Also checks for an app update (now and every 24 hours); renders only
// a small link when an update is waiting.
import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { isTauri } from "@tauri-apps/api/core"

import type { Locale } from "@/components/local/config"
import type { GateView } from "./types"

import { useUpdateCheck } from "../update/content"
import { readinessState } from "./actions"

const SEEN = "machine.readiness.launch"

export function LaunchGate({ lang }: { lang: Locale }) {
  const router = useRouter()
  const { update } = useUpdateCheck()

  useEffect(() => {
    if (!isTauri() || sessionStorage.getItem(SEEN)) return
    sessionStorage.setItem(SEEN, "1")
    let moved = false
    let off: (() => void) | undefined
    let live = true
    const toSetup = (gate: GateView | null | undefined, unset = false) => {
      // `unset`: kun has no readiness catalog on this computer, so chat cannot work; Setup leads from there.
      if (moved || (!unset && gate?.level !== "red")) return
      // Only from home: a person who already went elsewhere is not pulled away.
      if (window.location.pathname.replace(/\/+$/, "") !== `/${lang}`) return
      moved = true
      router.replace(`/${lang}/settings/`)
    }
    readinessState()
      .then((v) => v && (v.catalogFound ? toSetup(v.gate) : toSetup(null, true)))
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

  if (!update) return null
  return (
    <Link
      href={`/${lang}/health/`}
      className="fixed bottom-4 end-4 z-50 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg"
    >
      {lang === "ar" ? `تحديث ${update.version} جاهز` : `Update ${update.version} ready`}
    </Link>
  )
}
