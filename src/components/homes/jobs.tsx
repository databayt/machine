"use client"

// homes — the Mkan jobs: a dot, the name and schedule, why one is red, and run, pause or resume.
import { useState } from "react"
import { Pause, Play, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"

import { type T, Dot } from "../support/parts"
import { copy } from "./config"
import { Ask, type Doing } from "./parts"
import type { Job } from "./types"

const TONES = { ok: "ok", run: "run", fail: "fail" } as const

export function JobsView({ jobs, isAr, t, busy, doing }: { jobs: Job[]; isAr: boolean; t: T; busy: boolean; doing: Doing }) {
  const [asking, setAsking] = useState<Job | null>(null)
  const icon = (label: string, onClick: () => void, child: React.ReactNode) => (
    <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" disabled={busy} aria-label={label} title={label} onClick={onClick}>
      {child}
    </Button>
  )
  return (
    <div className="font-sans">
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {jobs.map((j) => (
          <li key={j.key} className="flex min-w-0 items-center gap-2 py-1.5">
            <Dot tone={TONES[j.tone as keyof typeof TONES] ?? "none"} />
            <span className="min-w-0 flex-1">
              <span dir="ltr" className="block truncate text-start text-sm">
                {j.name}
                {j.schedule ? <span className="text-muted-foreground text-xs"> · {j.schedule}</span> : null}
              </span>
              {j.why ? (
                <span dir="auto" title={j.why} className="text-muted-foreground block truncate text-xs">
                  {j.why}
                </span>
              ) : null}
            </span>
            {j.canRun ? icon(t(copy.run), () => setAsking(j), <Play className="size-3.5" />) : null}
            {j.canPause ? icon(t(copy.pause), () => doing("pause", j.key), <Pause className="size-3.5" />) : null}
            {j.canResume ? icon(t(copy.resume), () => doing("resume", j.key), <RotateCcw className="size-3.5" />) : null}
          </li>
        ))}
      </ul>
      <Ask
        question={asking ? `${asking.name}: ${t(copy.runAsk)}` : null}
        isAr={isAr}
        t={t}
        onYes={() => {
          if (asking) doing("run", asking.key)
          setAsking(null)
        }}
        onClose={() => setAsking(null)}
      />
    </div>
  )
}
