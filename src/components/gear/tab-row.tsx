"use client"

// gear/tab-row — the panel's first line: the selects, then the tabs, on one baseline. The tabs never wrap under the selects: when they do not fit
// they scroll sideways, with the open one kept in view. A phone is too narrow for that, so there they take a line of their own.
import { useEffect, useRef, useState } from "react"

import { TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { L, SettingTab } from "./pure"
import { TabLabel } from "./tab-label"

export function TabRow({ tabs, tab, onTab, onHover, selects, isAr }: { tabs: SettingTab[]; tab: string; onTab: (id: string) => void; onHover: (x: SettingTab) => void; selects: React.ReactNode; isAr: boolean }) {
  const l = (x: L) => (isAr ? x.ar : x.en)
  // How often each tab's word has played its motion: a hover or a pick plays it again.
  const [plays, setPlays] = useState<Record<string, number>>({})
  const play = (id: string) => setPlays((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }))
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector("[data-state=active]")?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [tab])
  return (
    <div className="flex items-center gap-x-1 gap-y-1 ps-1.75 font-sans text-sm max-sm:flex-wrap">
      {selects}
      <TabsList ref={list} className="no-scrollbar h-auto min-w-0 flex-1 flex-nowrap justify-start gap-x-4 overflow-x-auto rounded-none bg-transparent p-0 max-sm:basis-full">
        {tabs.map((x) => (
          <TabsTrigger
            key={x.id}
            value={x.id}
            // Keep focus in the box: Radix switches on mousedown and skips a prevented event, so switch here.
            onMouseDown={(e) => {
              e.preventDefault()
              onTab(x.id)
              play(x.id)
            }}
            onPointerEnter={() => (play(x.id), onHover(x))}
            className="h-auto flex-none cursor-pointer rounded-none border-0 bg-transparent px-0 py-1 font-sans text-sm font-normal text-muted-foreground/70 shadow-none transition-colors duration-150 hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none"
          >
            <TabLabel text={l(x.label)} isAr={isAr} run={plays[x.id] ?? 0} />
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  )
}
