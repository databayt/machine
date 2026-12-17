"use client"

// chat — the trace fold under a reply: one closed muted line (department, model, route, tools, time), and a tap opens the
// steps in place. No modal, no route. The screen stays bare until it is tapped.
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"

import { cn } from "@/lib/utils"
import { copy, tr } from "./config"
import { type RunTrace, steps, summaryLine, workedLine } from "./trace-pure"

const DOT: Record<string, string> = { fallback: "bg-amber-500/70", error: "bg-destructive/70" }

/** Nothing is drawn for a run that reported nothing. */
export function TraceFold({ trace, isAr }: { trace: RunTrace | undefined | null; isAr: boolean }) {
  const t = tr(isAr)
  const [open, setOpen] = useState(false)
  if (!trace) return null
  const worked = workedLine(trace, isAr)
  const line = worked ?? summaryLine(trace, isAr)
  const list = open ? steps(trace, isAr) : []
  if (!line && !trace.gate && !trace.route && !trace.tools.length) return null
  return (
    <div className="font-sans text-xs leading-5 text-muted-foreground/80">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? t(copy.traceHide) : t(copy.traceShow)}
        className="flex max-w-full items-center gap-1 text-start transition-colors hover:text-foreground"
      >
        {worked ? (
          <span aria-hidden dir="ltr" className="w-[2ch] shrink-0 text-center">✻</span>
        ) : (
          <ChevronRightIcon className={cn("size-3.5 shrink-0 transition-transform rtl:-scale-x-100", open && "rotate-90 rtl:-scale-x-100")} aria-hidden />
        )}
        <span dir="auto" className="truncate">{line || t(copy.traceLabel)}</span>
      </button>
      {open && (
        <ol className="mt-1.5 space-y-1.5 border-s border-border/60 ps-3">
          {list.map((s, i) => (
            <li key={i} className="flex items-start gap-2">
              <span aria-hidden className={cn("mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/40", DOT[s.kind])} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-medium text-foreground/80">{s.label}</span>
                  {s.ms !== undefined && <span className="tabular-nums" dir="ltr">{s.ms >= 1000 ? `${(s.ms / 1000).toFixed(1)}s` : `${Math.round(s.ms)}ms`}</span>}
                </div>
                <p dir="auto" className="break-words">
                  {/* Arabic labels next to Latin values: each "label: value" piece is isolated, so the line reads in order. */}
                  {s.detail.split("\n").map((ln, j) => (
                    <span key={j} className="block">
                      {ln.split(" · ").map((seg, k) => (
                        <span key={k}>
                          {k > 0 && " · "}
                          <bdi>{seg}</bdi>
                        </span>
                      ))}
                    </span>
                  ))}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
