"use client"

// chat — one tool call of a turn, as Claude Code prints it: `● Skill(account)` over `⎿ Loaded skill`. A tap opens the
// row, ctrl+o opens them all.
import { useState, useSyncExternalStore } from "react"

import { cn } from "@/lib/utils"
import { type RowState, type ToolRow, SHOWN_LINES } from "./rows-pure"
import { copy, tr } from "./config"

let allOpen = false
const readers = new Set<() => void>()
function onKey(e: KeyboardEvent) {
  if (e.key.toLowerCase() !== "o" || !e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return
  e.preventDefault()
  allOpen = !allOpen
  for (const r of readers) r()
}
function subscribe(reader: () => void) {
  if (!readers.size) window.addEventListener("keydown", onKey)
  readers.add(reader)
  return () => {
    readers.delete(reader)
    if (!readers.size) window.removeEventListener("keydown", onKey)
  }
}

const DOT: Record<RowState, string> = {
  run: "animate-pulse text-[color:var(--cli-dim)] motion-reduce:animate-none",
  ok: "text-emerald-600 dark:text-emerald-500",
  fail: "text-destructive",
  off: "text-[color:var(--cli-dim)]",
}

/** The `⎿` gutter with what stands after it; only the first line carries the mark. */
function Under({ first, children, className }: { first: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-baseline gap-[1ch]", className)}>
      <span aria-hidden className="w-[2ch] shrink-0 text-[color:var(--cli-dim)]">{first ? "⎿" : ""}</span>
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{children}</span>
    </div>
  )
}

const changed = (line: string) =>
  line.startsWith("+") ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" : line.startsWith("-") ? "bg-destructive/10 text-destructive" : undefined

export function ToolRowView({ row, isAr }: { row: ToolRow; isAr: boolean }) {
  const t = tr(isAr)
  const every = useSyncExternalStore(subscribe, () => allOpen, () => false)
  const [mine, setMine] = useState<boolean | null>(null)
  const [seen, setSeen] = useState(every)
  // ctrl+o wins over a row opened or closed by hand.
  if (seen !== every) {
    setSeen(every)
    setMine(null)
  }
  const open = mine ?? every
  const more = row.hidden > 0 || row.steps.length > 0 || (!row.body.length && row.full.length > 0)
  const lines = open && row.full.length ? row.full : row.body
  // While an agent works its newest steps show; a finished one folds to its count.
  const steps = open ? row.steps : row.state === "run" && !row.name.endsWith("…") ? row.steps.slice(-SHOWN_LINES) : []
  const left = Math.max(0, row.hidden - (lines.length - row.body.length))
  const note = row.note && !(open && !row.diff && row.full.length && row.state === "ok") ? row.note : null
  const head = (
    <>
      <span aria-hidden className={cn("shrink-0", DOT[row.state])}>●</span>
      <span className="min-w-0 break-words">
        {/* One isolated piece, so the bracket stays after the name in Arabic. */}
        <bdi dir={row.arg ? "ltr" : undefined}>
          <span className="font-semibold text-foreground">{row.name}</span>
          {row.arg && `(${row.arg})`}
        </bdi>
        {more && !open && <span className="text-[color:var(--cli-dim)]"> (ctrl+o)</span>}
      </span>
    </>
  )
  const size = "flex w-full items-baseline gap-[1ch] text-start"
  let n = 0
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="min-w-0 font-mono text-[13px] leading-6 text-foreground/75">
      {more ? (
        <button type="button" onClick={() => setMine(!open)} aria-expanded={open} aria-label={`${row.name}. ${open ? t(copy.hideSteps) : t(copy.showSteps)}`} className={size}>
          {head}
        </button>
      ) : (
        <div className={size}>{head}</div>
      )}
      {note && <Under first={n++ === 0}><bdi>{note}</bdi></Under>}
      {steps.map((s, i) => (
        <Under key={`s${i}`} first={n++ === 0} className={cn(s.state === "fail" && "text-destructive")}>
          <bdi dir="ltr">{s.text}</bdi>
        </Under>
      ))}
      {lines.length > 0 && (
        <Under first={n++ === 0}>
          {/* Output reads left to right; in Arabic the block still stands beside its mark. */}
          <span dir="ltr" className={cn("block text-start", isAr && "w-fit max-w-full", open && "max-h-96 overflow-y-auto")}>
            {lines.map((line, i) => (
              <span key={i} className={cn("block", row.diff ? changed(line) : row.state === "fail" && "text-destructive")}>
                {line || " "}
              </span>
            ))}
          </span>
        </Under>
      )}
      {left > 0 && (
        <Under first={n++ === 0} className="text-[color:var(--cli-dim)]">
          {isAr ? `… و${left.toLocaleString("ar-EG", { useGrouping: false })} سطر آخر` : `… +${left} ${left === 1 ? "line" : "lines"}`}
        </Under>
      )}
    </div>
  )
}
