"use client"

// terminal — the pieces of the terminal's tab header: a flat icon button and the tab name edited in place.
import { useRef } from "react"

import { ACCENT, MUTED } from "./theme"
import type { SessionInfo } from "./actions"

/** A flat header icon button. */
export function Icon({ label, onClick, children }: { label: string; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-7 items-center justify-center rounded-md hover:bg-black/5 data-[state=open]:bg-black/5"
      style={{ color: MUTED }}
    >
      {children}
    </button>
  )
}

/** The tab's name, edited in place: Enter saves, Esc cancels, leaving the field saves. */
export function NameField({ session, onDone }: { session: SessionInfo; onDone: (name: string | null) => void }) {
  const done = useRef(false)
  const finish = (name: string | null) => {
    if (done.current) return
    done.current = true
    onDone(name)
  }
  return (
    <input
      autoFocus
      defaultValue={session.name}
      maxLength={40}
      aria-label={session.name}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value)
        if (e.key === "Escape") finish(null)
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className="h-7 w-32 rounded border bg-white px-1.5 text-[15px] outline-none"
      style={{ borderColor: ACCENT }}
    />
  )
}
