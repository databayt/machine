"use client"

// social — Ads: every paid ad on a video post, one row each: its picture and words, state, money spent of the budget, days, reach, plays and end. A running or paused ad has a switch;
// the budget (total dollars, days) is changed with the steppers and Save; Remove asks first. A planned ad says it starts when its post goes out; a failed one shows why.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

import { ErrorLine, Muted, Pill } from "../support/parts"
import { openExternal } from "../brainstorm/actions"
import { BudgetSteppers } from "./ad-budget"
import { budgetProblem, canEditBudget, canSwitch, count, money, sameBudget, sortAds, stateTone, type Budget } from "./ads-pure"
import { copy } from "./config"
import { Chip, Num, Stamp, Thumb } from "./parts"
import { excerpt, labelOf, whenText } from "./pure"
import type { AdLimits, AdRow } from "./types"
import { useAds } from "./use-ads"
import type { Social } from "./use-social"

export function adProblemText(p: NonNullable<ReturnType<typeof budgetProblem>>, limits: AdLimits, isAr: boolean): string {
  const t = tr(isAr)
  return t(copy.adProblems[p]).replace("{max}", String(p === "days" ? limits.maxDays : limits.maxTotalDollars)).replace("{min}", String(limits.minDailyDollars))
}

function AdRowView({ ad, limits, isAr, busy, refusal, brandName, run }: { ad: AdRow; limits: AdLimits; isAr: boolean; busy: boolean; refusal: string | null; brandName: string; run: ReturnType<typeof useAds>["run"] }) {
  const t = tr(isAr)
  const saved: Budget = { dollars: ad.dollars, days: ad.days }
  const [draft, setDraft] = useState<Budget | null>(null)
  const [confirm, setConfirm] = useState(false)
  const budget = draft ?? saved
  const problem = budgetProblem(budget.dollars, budget.days, limits)
  const dirty = draft !== null && !sameBudget(draft, saved)
  const first = ad.mediaUrls[0]
  return (
    <li className={cn("flex flex-col gap-2 py-3", ad.state === "paused" && "opacity-70")}>
      <div className="flex items-start gap-3">
        <span className="bg-muted/60 grid size-12 shrink-0 place-items-center overflow-hidden rounded-md">{first ? <Thumb url={first} /> : null}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span dir="auto" className="line-clamp-2 text-sm leading-snug">
            {excerpt(ad.text, 140)}
          </span>
          <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span>{brandName}</span>
            <Chip tone={stateTone(ad.state)}>{t(copy.adStates[ad.state])}</Chip>
            <span>
              <Num>
                {money(ad.spent)} / {money(ad.dollars)}
              </Num>
            </span>
            <span>
              {t(copy.colDays)} <Num>{ad.days}</Num>
            </span>
            <span>
              {t(copy.colReach)} <Num>{count(ad.reach)}</Num>
            </span>
            <span>
              {t(copy.colPlays)} <Num>{count(ad.plays)}</Num>
            </span>
            {ad.endAt ? (
              <span>
                {t(copy.colEnds)} <Stamp>{whenText(ad.endAt, isAr)}</Stamp>
              </span>
            ) : null}
          </span>
        </div>
        {canSwitch(ad.state) ? <Switch checked={ad.state === "active"} busy={busy} aria-label={t(ad.state === "active" ? copy.adOn : copy.adOff)} onCheckedChange={(on) => void run(ad.id, { op: on ? "enable" : "disable", id: ad.id })} /> : null}
      </div>
      {ad.state === "planned" ? <p className="text-muted-foreground text-xs">{t(copy.adWaits)}</p> : null}
      {ad.state === "failed" && ad.error ? (
        <p dir="auto" className="text-destructive text-xs">
          {ad.error}
        </p>
      ) : null}
      {canEditBudget(ad.state) ? (
        <div className="flex flex-wrap items-center gap-3">
          <BudgetSteppers budget={budget} limits={limits} isAr={isAr} disabled={busy} onChange={(b) => setDraft(b)} />
          {dirty ? (
            <Pill variant="default" disabled={busy || problem !== null} onClick={() => void run(ad.id, { op: "budget", id: ad.id, dollars: budget.dollars, days: budget.days }).then((ok) => ok && setDraft(null))}>
              {t(copy.adSave)}
            </Pill>
          ) : null}
        </div>
      ) : null}
      {problem && dirty ? <p className="text-destructive text-xs">{adProblemText(problem, limits, isAr)}</p> : null}
      {confirm ? (
        <div className="bg-muted/50 flex flex-col gap-2 rounded-xl p-3">
          <p className="text-sm">
            {t(copy.adRemoveTitle)} <span className="text-muted-foreground">{t(copy.adRemoveHint)}</span>
          </p>
          <div className="flex gap-2">
            <Pill variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>
              {t(copy.cancel)}
            </Pill>
            <Pill variant="default" disabled={busy} onClick={() => void run(ad.id, { op: "remove", id: ad.id }).then((ok) => ok && setConfirm(false))}>
              {t(copy.adRemove)}
            </Pill>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Pill variant="ghost" disabled={busy} onClick={() => setConfirm(true)}>
            {t(copy.adRemove)}
          </Pill>
          {ad.url ? <Pill onClick={() => void openExternal(ad.url as string)}>{t(copy.openAd)}</Pill> : null}
        </div>
      )}
      <ErrorLine error={refusal} />
    </li>
  )
}

export function AdsView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const a = useAds(true)
  if (a.error) return <ErrorLine error={a.error} />
  if (!a.loaded) return <Muted>{t(copy.loading)}</Muted>
  if (a.ads.length === 0) return <Muted>{t(copy.noAds)}</Muted>
  const products = s.config?.products ?? []
  return (
    <ul className="divide-foreground/10 divide-y">
      {sortAds(a.ads).map((ad) => (
        <AdRowView key={ad.id} ad={ad} limits={a.limits} isAr={isAr} busy={a.busyId === ad.id} refusal={a.refusal?.id === ad.id ? a.refusal.text : null} brandName={labelOf(products, ad.brand, isAr)} run={a.run} />
      ))}
    </ul>
  )
}
