"use client"

// mathematics/scored — the formula with its weights, and your score now.
import { tr } from "@/components/chat/config"

import { mine, type Summary } from "../points/pure"
import { copy, fill, WEIGHTS } from "./config"
import { score } from "./score"
import type { Contributions } from "./types"

export function Scored({ isAr, summary, login, activity }: { isAr: boolean; summary: Summary | null | undefined; login: string | null; activity: Contributions | null }) {
  const t = tr(isAr)
  const points = summary ? mine(summary, login).all : 0
  const formula = fill(t(copy.formula), { point: WEIGHTS.point, review: WEIGHTS.review, pr: WEIGHTS.pullRequest, issue: WEIGHTS.issue, commit: WEIGHTS.commit })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed">{formula}</p>
      <div className="flex flex-col gap-1">
        <span dir="ltr" className="text-5xl font-semibold leading-none tabular-nums">
          {score(points, activity, WEIGHTS)}
        </span>
        <span className="text-sm text-muted-foreground">{t(copy.yourScore)}</span>
      </div>
      <p className="text-sm text-muted-foreground">{t(copy.scoredNote)}</p>
    </div>
  )
}
