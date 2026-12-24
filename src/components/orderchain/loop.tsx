"use client"

// orderchain — the closed loop as a plain drawing, with the part at work lit. A click on a part says what it is.
import { useState } from "react"

import { cn } from "@/lib/utils"

import type { T } from "../support/parts"
import { copy } from "./config"
import { arrows, boxes, LOOP } from "./loop-pure"
import type { Part } from "./pure"

export function LoopDrawing({ parts, lit, moving, isAr, t }: { parts: Part[]; lit: string | null; moving: boolean; isAr: boolean; t: T }) {
  const [open, setOpen] = useState<string | null>(null)
  const named = new Map(parts.map((p) => [p.id, p]))
  const shown = open ? named.get(open) : undefined
  return (
    <div className="flex flex-col gap-2">
      {/* The drawing keeps its size and scrolls on a narrow window: smaller, its words could not be read. */}
      <div className="overflow-x-auto pb-1">
        <div className="relative" style={{ width: LOOP.width, height: LOOP.height }} role="group" aria-label={t(copy.drawing)}>
          <svg aria-hidden width={LOOP.width} height={LOOP.height} className="text-foreground/50 absolute inset-0">
            {arrows(isAr).map((a) => (
              <g key={a.line}>
                <path d={a.line} fill="none" stroke="currentColor" strokeWidth={1.25} />
                <path d={a.head} fill="currentColor" />
              </g>
            ))}
          </svg>
          {boxes(isAr).map((b) => {
            const part = named.get(b.id)
            if (!part) return null
            const on = lit === b.id
            return (
              <button
                key={b.id}
                type="button"
                aria-expanded={open === b.id}
                aria-current={on ? "step" : undefined}
                aria-label={t(part.title)}
                title={t(part.title)}
                onClick={() => setOpen(open === b.id ? null : b.id)}
                style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
                className={cn(
                  "bg-background absolute flex items-center justify-center border px-1.5 text-center text-xs leading-tight transition-colors duration-150",
                  b.round ? "rounded-full" : "rounded-lg",
                  on ? "border-foreground bg-foreground text-background" : "border-foreground/40 hover:border-foreground",
                  open === b.id && !on && "border-foreground",
                  on && moving && "motion-safe:animate-pulse",
                )}
              >
                {b.round ? "±" : t(part.title)}
              </button>
            )
          })}
        </div>
      </div>
      {shown ? (
        <div className="flex flex-col gap-1 text-sm">
          <p>
            <span className="font-medium">{t(shown.title)}</span>
            {shown.who ? <span className="text-muted-foreground"> · {t(shown.who)}</span> : null}
          </p>
          {[shown.note, shown.why, shown.fails].map((x) => (x ? <p key={x.en} className="text-muted-foreground text-xs leading-relaxed">{t(x)}</p> : null))}
        </div>
      ) : null}
    </div>
  )
}
