"use client"

// delivery — one repo: its `main`, its pull requests and its deploy numbers. Show only.
import { cn } from "@/lib/utils"

import { openExternal } from "../brainstorm/actions"
import { tr } from "../chat/config"
import { copy, FLOW, STATE, TIER } from "./config"
import { count, hours, minutes, percent, perWeek, tierMix } from "./pure"
import type { RepoView } from "./types"

const DOT = { green: "bg-emerald-600", red: "bg-destructive", running: "bg-amber-600", none: "bg-muted-foreground/40" } as const

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dd dir="ltr" className="truncate text-start text-base font-medium tabular-nums">
        {value}
      </dd>
      <dt className="text-muted-foreground truncate text-xs">{label}</dt>
    </div>
  )
}

const grid = "grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4"

export function RepoCard({ row, isAr, days }: { row: RepoView; isAr: boolean; days: number }) {
  const t = tr(isAr)
  const { repo, flow, main, pulls, dora, error } = row
  const window = `${t(copy.last)} ${days} ${t(copy.days)}`
  // A repo that commits to main merges no pull requests: it shows only what is open there, as kun's page does.
  const merges = flow === "pull-request" || pulls.merged > 0
  const hasPulls = merges || pulls.open > 0
  const mix = tierMix(pulls.tiers)
  return (
    <li className="bg-background flex min-w-0 flex-col gap-4 rounded-2xl p-4">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="min-w-0 truncate font-medium">
          <bdi>{repo}</bdi>
        </h3>
        <span className="text-muted-foreground text-xs">{t(FLOW[flow])}</span>
      </div>
      {error ? (
        <p className="text-muted-foreground text-sm">
          <bdi>{error}</bdi>
        </p>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[main.state])} />
            <span className={cn("font-medium", main.state === "red" && "text-destructive")}>
              {t(STATE[main.state])}
              {main.state === "red" && row.redForHours !== null && `${isAr ? "، منذ " : ", for "}${hours(row.redForHours, isAr)}`}
            </span>
            {main.url && (
              <button type="button" onClick={() => void openExternal(main.url as string)} className="text-primary rounded-full px-2 py-0.5 text-xs transition-colors hover:bg-muted">
                {t(copy.openRun)}
              </button>
            )}
          </div>
          {main.runs === 0 ? (
            <p className="text-muted-foreground text-sm">{t(copy.noRun)}</p>
          ) : (
            <dl className={grid} aria-label={window}>
              <Stat label={`${t(copy.passRate)} · ${window}`} value={`${percent(main.passRate)} (${main.passed}/${main.runs})`} />
              <Stat label={`${t(copy.redTime)} · ${window}`} value={hours(main.hoursRed, isAr)} />
            </dl>
          )}
          {hasPulls && (
            <div className="flex flex-col gap-2">
              <h4 className="text-muted-foreground text-xs">{t(copy.pulls)}</h4>
              <dl className={grid}>
                {merges && (
                  <>
                    <Stat label={t(copy.merged)} value={String(pulls.merged)} />
                    <Stat label={t(copy.medianLines)} value={count(pulls.medianLines)} />
                    <Stat label={t(copy.over400)} value={percent(pulls.over400)} />
                    <Stat label={t(copy.toMerge)} value={minutes(pulls.medianOpenToMergeMinutes, isAr)} />
                  </>
                )}
                <Stat label={t(copy.open)} value={String(pulls.open)} />
                <Stat label={t(copy.oldest)} value={hours(pulls.oldestOpenHours, isAr)} />
              </dl>
              {mix.length > 0 && (
                <p className="text-muted-foreground text-xs">
                  {t(copy.tiers)}:{" "}
                  {mix.map((x) => (
                    <span key={x.key} className="me-3 whitespace-nowrap">
                      {t(TIER[x.key])} <span dir="ltr" className="text-foreground tabular-nums">{x.n}</span>
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <h4 className="text-muted-foreground text-xs">
              {t(copy.dora)}
              {dora && ` · ${t(dora.source === "releases" ? copy.viaReleases : copy.viaDeployments)}`}
            </h4>
            {dora && dora.deployments > 0 ? (
              <dl className={grid}>
                <Stat label={`${t(copy.perWeek)} (${dora.deployments})`} value={perWeek(dora.perWeek)} />
                <Stat label={t(copy.leadTime)} value={hours(dora.leadTimeHoursMedian, isAr)} />
                <Stat label={t(copy.changeFail)} value={percent(dora.changeFailRate)} />
                <Stat label={t(copy.recovery)} value={hours(dora.recoveryHoursMedian, isAr)} />
                <Stat label={t(copy.rework)} value={percent(dora.reworkRate)} />
              </dl>
            ) : (
              <p className="text-muted-foreground text-sm">{t(copy.noDeploys)}</p>
            )}
          </div>
        </>
      )}
    </li>
  )
}
