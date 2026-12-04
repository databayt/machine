"use client"

// The install's "your turn" line, kept in sight when the person leaves the Install screen: a small bar over
// everything else while a sign-in waits (a code to type, a page to finish). It sits in the shell layout.
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { installState, onInstallEvent, type InstallSnapshot } from "./actions"
import { copy } from "./config"
import { needsPerson } from "./pure"

export function InstallBanner({ lang }: { lang: Locale }) {
  const path = usePathname()
  const [snap, setSnap] = useState<InstallSnapshot | null>(null)

  useEffect(() => {
    let off: (() => void) | undefined
    let live = true
    const refresh = () => void installState().then((s) => live && setSnap(s)).catch(() => {})
    refresh()
    void onInstallEvent(refresh).then((f) => (live ? (off = f) : f()))
    return () => {
      live = false
      off?.()
    }
  }, [])

  if (!needsPerson(snap) || path.includes("/install")) return null
  const isAr = lang === "ar"
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-3 bg-foreground px-4 py-2 text-sm text-background" dir={isAr ? "rtl" : "ltr"}>
      <span>{isAr ? copy.banner.ar : copy.banner.en}</span>
      <Link href={`/${lang}/install/`} className="rounded-full bg-background px-3 py-1 font-medium text-foreground">
        {isAr ? copy.bannerGo.ar : copy.bannerGo.en}
      </Link>
    </div>
  )
}
