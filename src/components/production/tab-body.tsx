"use client"

import dynamic from "next/dynamic"

import { cn } from "@/lib/utils"
import type { JobSpec } from "../sales/jobs"
import type { T } from "../support/parts"
import type { Film } from "./film"
import { FilmList } from "./film-list"
import { NetworkTab } from "./network"
import { QueueTab } from "./queue"
import { StageList } from "./stage-list"
import type { L, SettingGroup, SettingTab } from "./settings-pure"
import { visibleOptions } from "./settings-pure"
import { ToolsTab } from "./tools"
import type { FilmSummary } from "./types"

const SalesJobs = dynamic(() => import("../sales/jobs-view").then((m) => m.SalesJobs))

/** What a tab's body draws from: the strip's films, the open film and the choices on screen. */
export interface TabCtx {
  isAr: boolean
  t: T
  repo: string
  films: FilmSummary[]
  id: string | null
  film: Film | null
  busy: boolean
  stageOpen: { film: string; stage: string } | null
  /** Changes when the ledger may have changed (a run ended, the chat locked a stage): the Queue and Tools read again. */
  stamp: string
  jobs: JobSpec[]
  picks: Record<string, string>
  onStage: (stage: string) => void
  onNew: () => void
  onPick: (id: string) => void
  choose: (g: SettingGroup, value: string) => void
}

/** The body of one tab: the stages, the network map, the queue, the tools, the team's jobs, the films, or the choices. */
export function TabBody({ x, c }: { x: SettingTab; c: TabCtx }) {
  const l = (v: L) => (c.isAr ? v.ar : v.en)
  if (x.id === "stages") return <StageList film={c.film} t={c.t} onStage={c.onStage} />
  if (x.source === "network") return <NetworkTab isAr={c.isAr} repo={c.repo} t={c.t} films={c.films} id={c.id} film={c.film} busy={c.busy} open={c.stageOpen} onStage={c.onStage} />
  if (x.source === "video-queue") return <QueueTab repo={c.repo} isAr={c.isAr} t={c.t} id={c.id} stamp={c.stamp} onPick={c.onPick} />
  if (x.source === "video-tools") return <ToolsTab t={c.t} stamp={c.stamp} />
  if (x.source === "team-jobs") return <SalesJobs jobs={c.jobs} lang={c.isAr ? "ar" : "en"} />
  if (x.source) return <FilmList films={c.films} film={c.film} id={c.id} t={c.t} onNew={c.onNew} onPick={c.onPick} />
  return (
    <div className="space-y-2.5 font-sans">
      {x.groups.map((g) => (
        <div key={g.key} className="flex items-center gap-3">
          <span className="w-20 shrink-0 text-xs text-muted-foreground">{l(g.label)}</span>
          <div className="flex flex-wrap gap-1.5">
            {visibleOptions(g, !!c.id).map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={c.picks[g.key] === o.value}
                title={o.hint ? l(o.hint) : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => c.choose(g, o.value)}
                className={cn(
                  "rounded-full px-3 py-1 text-sm transition-colors duration-150",
                  c.picks[g.key] === o.value ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                <bdi>{l(o.label)}</bdi>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
