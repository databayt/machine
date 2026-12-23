"use client"

// sales — the Queue's lanes in one row, the most relevant first, and a More menu for the rest. A red dot marks a lane that is stalled.
import { ChevronDownIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import type { T } from "../support/parts"
import { laneCopy } from "./lanes-config"
import { type QueueLane, splitLanes } from "./queue-lanes"

const pill = "h-7 shrink-0 rounded-full px-3 text-xs"

export function LanePills({ lanes, picked, onPick, isAr, t }: { lanes: QueueLane[]; picked: string; onPick: (key: string) => void; isAr: boolean; t: T }) {
  const { row, more } = splitLanes(lanes, picked)
  // Two brands in one list have lanes of the same name: there the brand is said too.
  const two = new Set(lanes.map((l) => l.brand.id)).size > 1
  const name = (l: QueueLane) => (two && lanes.some((x) => x.key !== l.key && x.lane.id === l.lane.id) ? `${t(l.lane.title)} · ${t(l.brand.title)}` : t(l.lane.title))
  return (
    <div className="flex items-center gap-1">
      <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto" role="tablist" aria-label={t({ en: "Lane", ar: "المسار" })}>
        {row.map((l) => (
          <Button key={l.key} type="button" role="tab" aria-selected={l.key === picked} size="sm" variant={l.key === picked ? "secondary" : "ghost"} className={cn(pill, l.key === picked ? "text-foreground font-semibold" : "text-muted-foreground font-normal")} onClick={() => onPick(l.key)}>
            {name(l)}
            <Stalled on={l.row?.stalled === true} t={t} />
          </Button>
        ))}
      </div>
      {more.length > 0 ? (
        <DropdownMenu dir={isAr ? "rtl" : "ltr"}>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" variant="ghost" className={cn(pill, "text-muted-foreground gap-1 font-normal")}>
              {t({ en: "More", ar: "المزيد" })}
              <Stalled on={more.some((l) => l.row?.stalled === true)} t={t} />
              <ChevronDownIcon className="size-3.5" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto rounded-2xl p-1.5">
            {more.map((l) => (
              <DropdownMenuItem key={l.key} className="rounded-lg px-2.5" onSelect={() => onPick(l.key)}>
                {name(l)}
                <Stalled on={l.row?.stalled === true} t={t} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}

function Stalled({ on, t }: { on: boolean; t: T }) {
  return on ? <span role="img" aria-label={t(laneCopy.stalled)} title={t(laneCopy.stalled)} className="bg-destructive ms-1.5 inline-block size-1.5 rounded-full" /> : null
}
