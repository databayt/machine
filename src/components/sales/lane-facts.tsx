"use client"

// sales — the facts of one outreach lane, opened from its line in Sending: what it waits for, who sends it, its last progress and its next step, and
// "Stalled" when nothing moved for 7 days. Rust decides all of it; this only words it. A lane with no record says "no record yet" and is never called stalled.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { JobSpec } from "./jobs"
import { LaneSwitch } from "./lane-switch"
import { switchCopy } from "./lane-switch-config"
import { Num } from "./parts"
import { laneCopy, nextStep, progressKind, waitsFor } from "./lanes-config"
import { progressAgo } from "./lanes-pure"
import type { LaneRow } from "./types"

export function LaneFacts({ row, lang, jobs = [] }: { row: LaneRow; lang: Locale; /** The department's jobs from the settings: a job lane's switch takes its confirm text from here. */ jobs?: JobSpec[] }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const ago = progressAgo(row, isAr)
  const kind = row.progress ? progressKind[row.progress] : undefined
  const next = nextStep[row.next]
  return (
    <dl className="border-foreground/10 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border p-3 text-xs">
      <Fact label={t(laneCopy.waits)}>{waitsFor[row.state] ? t(waitsFor[row.state]) : row.state}</Fact>
      <Fact label={t(laneCopy.sender)}>
        <Num>{row.sender}</Num>
      </Fact>
      <Fact label={t(laneCopy.progress)}>
        {ago === null ? (
          <span className="text-muted-foreground">{t(laneCopy.noRecord)}</span>
        ) : (
          <>
            {ago}
            {kind ? <span className="text-muted-foreground">{` · ${t(kind)}`}</span> : null}
            {row.stalled ? <span className="text-destructive font-semibold">{` · ${t(laneCopy.stalled)}`}</span> : null}
          </>
        )}
      </Fact>
      <Fact label={t(laneCopy.next)}>
        {next ? t(next) : row.next}
        {row.next === "send" && row.dailyCap > 0 ? ` · ${row.dailyCap}${isAr ? " في اليوم" : "/day"}` : null}
      </Fact>
      <Fact label={t(switchCopy.label)}>
        <LaneSwitch key={`${row.brand}/${row.id}`} row={row} lang={lang} jobs={jobs} />
      </Fact>
    </dl>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}
