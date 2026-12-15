"use client"

// voice — the entry of live voice mode: a waveform button in the composer. Nothing outside the app.
import { useEffect, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { AudioLinesIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { openConverse } from "./converse-open"

export function ConverseButton({ lang, className }: { lang: Locale; className?: string }) {
  const [available, setAvailable] = useState(false)
  useEffect(() => setAvailable(isTauri()), [])
  if (!available) return null
  const label = lang === "ar" ? "محادثة صوتية" : "Voice conversation"
  return (
    <button
      type="button"
      onClick={openConverse}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
    >
      <AudioLinesIcon className="size-[22px]" aria-hidden />
    </button>
  )
}
