"use client"

// The one mounted ReportIssue: controlled, no visible trigger (screens carry no chrome). It opens from the
// keyboard (Cmd/Ctrl+Shift+I), the `report:open` event a native menu may emit, or the block's own
// `open-report-issue` window event.
import { listen } from "@tauri-apps/api/event"
import { isTauri } from "@tauri-apps/api/core"
import * as React from "react"

import { ReportIssue } from "./report-issue"

export function ReportMount({ lang }: { lang: "en" | "ar" }) {
  const [open, setOpen] = React.useState(false)

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.code === "KeyI") {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  React.useEffect(() => {
    if (!isTauri()) return
    let off: (() => void) | undefined
    let gone = false
    void listen("report:open", () => setOpen(true)).then((fn) => {
      if (gone) fn()
      else off = fn
    })
    return () => {
      gone = true
      off?.()
    }
  }, [])

  return <ReportIssue lang={lang} variant="none" signedIn open={open} onOpenChange={setOpen} />
}
