"use client"

import { LockIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { T } from "../support/parts"
import { copy } from "./config"
import { type Film, type Light, STAGES, gateOf, lightOf } from "./film"
import { ListButton } from "./row-button"

const LIGHT: Record<Light, string> = {
  green: "bg-emerald-500",
  orange: "bg-orange-500",
  red: "bg-red-500",
  grey: "bg-foreground/20",
}

/** The stages tab: one row per stage with its number, its progress, its gate and its light; a tap brings the stage into the chat. */
export function StageList({ film, t, onStage }: { film: Film | null; t: T; onStage: (stage: string) => void }) {
  return (
    <>
      {film ? null : <p className="pb-1 font-sans text-xs text-muted-foreground">{t(copy.pickFilm)}</p>}
      <ul className="flex flex-col divide-y divide-foreground/10 font-sans">
        {(film ? film.stages.map((s) => s.name) : [...STAGES]).map((name, i) => {
          const s = film?.stages.find((y) => y.name === name)
          const gate = film ? gateOf(film, name) : null
          const isNext = film?.next?.name === name
          const light = s ? lightOf(s, isNext) : "grey"
          return (
            <li key={name}>
              <ListButton active={isNext} disabled={!film} onClick={() => onStage(name)} className="h-9 items-center gap-2.5">
                <span dir="ltr" className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {String(s?.n ?? i + 1).padStart(2, "0")}
                </span>
                <span className={cn("min-w-0 flex-1 truncate text-start text-sm capitalize", isNext && "font-medium")}>
                  <bdi dir="ltr">{name}</bdi>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {s ? (s.variants ? `${s.variants.done}/${s.variants.total} ${t(copy.variants)}` : s.done ? t(copy.done) : t(copy.todo)) : ""}
                    {gate && (
                      <>
                        {" · "}
                        <bdi>{gate.name}</bdi> {gate.signed ? "✔" : "○"}
                      </>
                    )}
                  </span>
                  {s?.locked && <LockIcon role="img" aria-label={t(copy.locked)} className="size-3" />}
                  <span role="img" aria-label={t(copy[light])} className={cn("size-2 rounded-full", LIGHT[light])} />
                </span>
              </ListButton>
            </li>
          )
        })}
      </ul>
    </>
  )
}
