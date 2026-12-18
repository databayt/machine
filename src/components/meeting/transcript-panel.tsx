"use client"

// meeting — what the transcript shows: the banner every person in the room sees, and the live lines of the person transcribing.
import { useEffect, useRef } from "react"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { copy, type Text } from "./config"
import { clockOf } from "./transcript-pure"
import type { Line } from "./types"
import type { Phase } from "./use-transcribe"

/** "This meeting is being transcribed", for everyone, while anyone says they are transcribing. */
export function TranscribingBanner({ text, names }: { text: string; names: string[] }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
      <p role="status" title={names.join(", ")} className="pointer-events-auto flex items-center gap-2 rounded-full bg-neutral-800/90 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur" dir="auto">
        <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden />
        {text}
      </p>
    </div>
  )
}

interface PanelProps {
  lines: Line[]
  phase: Phase
  notice: Text | null
  /** Whether the lines will be written to the note; null while it is being found out. */
  mayNote: boolean | null
  t: (text: Text) => string
  onClose: () => void
}

/** A side panel on a wide screen, a bottom sheet on a narrow one: name, time and words of each sentence, newest at the bottom. */
export function TranscriptPanel({ lines, phase, notice, mayNote, t, onClose }: PanelProps) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    // Follow the newest line, unless the person scrolled up to read.
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight
  }, [lines.length])

  const status = phase === "starting" ? copy.transcriptStarting : phase === "saving" ? copy.transcriptSaving : phase === "on" ? (mayNote === false ? copy.transcriptPrivate : copy.transcriptLocal) : notice
  return (
    <aside className="absolute inset-x-3 bottom-24 z-10 flex h-56 flex-col overflow-hidden rounded-xl bg-neutral-900/95 text-white shadow-lg backdrop-blur sm:inset-x-auto sm:end-3 sm:top-14 sm:h-auto sm:w-80" aria-label={t(copy.transcriptTitle)}>
      <header className="flex items-center justify-between border-b border-white/10 px-3 py-2 text-sm font-medium">
        {t(copy.transcriptTitle)}
        {phase === "off" && (
          <button type="button" className="rounded p-1 text-neutral-300 hover:bg-white/10" aria-label={t(copy.close)} title={t(copy.close)} onClick={onClose}>
            <XIcon className="size-4" />
          </button>
        )}
      </header>
      <div ref={box} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2 text-sm">
        {lines.length === 0 && phase === "on" && <p className="text-neutral-400">{t(copy.transcriptListening)}</p>}
        {lines.map((l, i) => (
          <p key={`${l.atMs}-${i}`}>
            <span className="font-medium">{l.name}</span> <span className="text-xs tabular-nums text-neutral-400">{clockOf(l.atMs)}</span>
            <span className="block text-neutral-100" dir="auto">
              {l.text}
            </span>
          </p>
        ))}
      </div>
      {status && (
        <p className={cn("border-t border-white/10 px-3 py-2 text-xs", phase === "off" ? "text-amber-300" : "text-neutral-400")} role="status" dir="auto">
          {t(status)}
        </p>
      )}
    </aside>
  )
}
