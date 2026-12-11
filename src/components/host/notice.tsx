"use client"

// One quiet pill when the computer is in trouble (low disk, memory or battery). Polled every minute; the
// person can hide it until the problem clears (kept per device in localStorage). Mounted once in the shell.
import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { hostNotice } from "./actions"
import { noticeLine, visibility } from "./pure"

const KEY = "kunHostHidden"
const EVERY = 60_000

function stored(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export function HostNotice({ lang }: { lang: Locale }) {
  const [line, setLine] = useState("")

  useEffect(() => {
    let live = true
    const poll = () =>
      void hostNotice()
        .then((n) => {
          if (!live || !n) return
          const v = visibility(n.problems, stored())
          localStorage.setItem(KEY, JSON.stringify(v.hidden))
          setLine(v.show ? noticeLine(n, lang === "ar") : "")
        })
        .catch(() => {})
    poll()
    const id = setInterval(poll, EVERY)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [lang])

  if (!line) return null
  const isAr = lang === "ar"
  const hide = () => {
    // Hide what is showing now: store every current problem, the next poll keeps or clears it.
    void hostNotice().then((n) => {
      if (n) localStorage.setItem(KEY, JSON.stringify(n.problems))
      setLine("")
    })
  }
  return (
    <div
      role="status"
      dir={isAr ? "rtl" : "ltr"}
      className="fixed bottom-3 start-3 z-40 flex max-w-[90vw] items-center gap-2 rounded-full bg-foreground/90 px-3 py-1.5 text-xs text-background"
    >
      <span className="truncate">{line}</span>
      <button type="button" onClick={hide} aria-label={isAr ? "إخفاء" : "Hide"} className="ms-1 opacity-70 hover:opacity-100">
        ✕
      </button>
    </div>
  )
}
