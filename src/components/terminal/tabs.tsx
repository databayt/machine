"use client"

// terminal — the pieces of the terminal's tab header: a flat icon button and the tab name edited in place.
import { useRef, useState } from "react"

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

/** The tab's name, edited in place: Enter saves, Esc cancels, leaving the field saves. The field grows with the name. */
export function NameField({ session, onDone }: { session: SessionInfo; onDone: (name: string | null) => void }) {
  const done = useRef(false)
  const [name, setName] = useState(session.name)
  const finish = (to: string | null) => {
    if (done.current) return
    done.current = true
    onDone(to)
  }
  return (
    <input
      autoFocus
      value={name}
      onChange={(e) => setName(e.currentTarget.value)}
      maxLength={40}
      aria-label={session.name}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        // The key ends here: the page's own Esc leaves full screen. Enter that picks an IME word is not a save.
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === "Enter") finish(name)
        if (e.key === "Escape") finish(null)
      }}
      onBlur={() => finish(name)}
      className="h-7 rounded border bg-white px-1.5 text-[15px] outline-none"
      style={{ borderColor: ACCENT, width: `calc(${Math.max(name.length, 5) + 1}ch + 14px)` }}
    />
  )
}
