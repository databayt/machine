"use client"

// docs/lanes-map — the lanes as a network, drawn by the Video Network tab's own map: tap a lane to light its road, and read under
// the map what you say to get there, what runs it and in which steps.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { NetworkMap } from "../production/network-map"
import { litLanes } from "./lanes-map-pure"
import { LANES, MAP_TOOLS } from "./stations/lanes-table"

const HEADS = {
  request: { en: "Request", ar: "الطلب" },
  lane: { en: "Lane", ar: "المسار" },
  layer: { en: "Layer", ar: "الطبقة" },
  tool: { en: "Tools", ar: "الأدوات" },
}

export function LanesMap({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [picked, setPicked] = useState("brainstorm")
  const lane = LANES.find((l) => l.id === picked)!
  return (
    <div className="flex max-h-full w-[760px] shrink-0 flex-col gap-3 overflow-y-auto">
      <NetworkMap
        lit={litLanes(picked)}
        isAr={isAr}
        t={t}
        canStage={false}
        onStage={() => {}}
        onLane={setPicked}
        heads={[t(HEADS.request), t(HEADS.lane), t(HEADS.layer), t(HEADS.tool)]}
        toolName={(id) => t(MAP_TOOLS.find((x) => x.id === id)!.label)}
      />
      <div className="text-sm leading-relaxed" aria-live="polite">
        <p className="font-semibold">{t(lane.label)}</p>
        <p>{t(lane.says)}</p>
        <p className="text-muted-foreground">
          {t(lane.runs)} {t(lane.flow)}
        </p>
      </div>
    </div>
  )
}
