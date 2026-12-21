"use client"

// terminal — the page inside the terminal's own window: the tool window alone, no sidebar, menu or banners.
import { useCallback, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { getCurrentWindow } from "@tauri-apps/api/window"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { useInMachine } from "../shell/content"
import { LangDir } from "../shell/lang-dir"
import { terminalFullscreen, terminalWindowClose } from "./actions"
import { copy } from "./config"
import { TerminalTool } from "./tool"

import "@fontsource-variable/jetbrains-mono"
import "@xterm/xterm/css/xterm.css"
import "./scrollbar.css"

const back = () => void terminalWindowClose().catch(() => {})

/** Moving, resizing and minimizing are the system's own title bar. Closing the window ends no session. */
export function TerminalWindow() {
  const lang: Locale = useSearchParams().get("lang") === "ar" ? "ar" : "en"
  const inApp = useInMachine()
  const [full, setFull] = useState(false)

  // The green button and the system's shortcuts change it too, and each of them resizes the window.
  useEffect(() => {
    if (!inApp) return
    const read = () => void getCurrentWindow().isFullscreen().then(setFull).catch(() => {})
    read()
    window.addEventListener("resize", read)
    return () => window.removeEventListener("resize", read)
  }, [inApp])
  const toggle = useCallback(() => void terminalFullscreen(!full).catch(() => {}), [full])

  if (!inApp) return null
  return (
    <main className="fixed inset-0 overflow-hidden bg-white">
      <LangDir lang={lang} />
      <TerminalTool lang={lang} titled full={full} backLabel={tr(lang === "ar")(copy.backToApp)} onBack={back} onFull={toggle} onEmpty={back} />
    </main>
  )
}
