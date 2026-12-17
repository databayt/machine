"use client"

// social — the ad on a row of the queue list. RowAd sits on the date's line: "Add ad" when the post can take one, else the ad's chip and, for a
// running or paused ad, its switch. RowAdAdd opens under that line: the budget, what pressing the button does with the money, and the button.
// Budget changes and Remove stay in the opened post (ad-section.tsx).
import { useState } from "react"

import { tr } from "@/components/chat/config"
import { Switch } from "@/components/ui/switch"
import { useAction } from "@/lib/use-action"
import { cn } from "@/lib/utils"

import { ErrorLine, Pill } from "../support/parts"
import { socialAdsOp } from "./actions"
import { BudgetSteppers } from "./ad-budget"
import { adChipDim, adChipLabel, adChipShown, budgetProblem, canAddAd, canSwitch, DEFAULT_LIMITS, defaultBudget, money, startsNow, type Budget } from "./ads-pure"
import { copy } from "./config"
import { Chip } from "./parts"
import type { AdOp, QueueItem } from "./types"

/** The row's ad and its one change at a time: asked of kun, then the queue is read again, whatever the answer. */
export function useRowAd(item: QueueItem, reload: () => Promise<void>) {
  const act = useAction()
  const [adding, setAdding] = useState(false)
  const send = (op: AdOp) =>
    void act.run(async () => {
      try {
        await socialAdsOp(op)
        setAdding(false)
      } finally {
        await reload()
      }
    })
  return { item, busy: act.busy, error: act.error, adding: adding && canAddAd(item), setAdding, send }
}
type RowAdState = ReturnType<typeof useRowAd>

export function RowAd({ a, isAr }: { a: RowAdState; isAr: boolean }) {
  const t = tr(isAr)
  const ad = a.item.ad
  return (
    <>
      {adChipShown(ad) ? (
        <span className={cn("inline-flex items-center gap-1", adChipDim(ad) && "opacity-50")}>
          <Chip tone={ad.state === "failed" ? "fail" : ad.state === "active" ? "ok" : "run"}>{adChipLabel(ad)}</Chip>
          {t(copy.adStates[ad.state])}
        </span>
      ) : null}
      {ad && canSwitch(ad.state) ? <Switch data-no-drag checked={ad.state === "active"} busy={a.busy} aria-label={t(copy.adSwitch)} onCheckedChange={(on) => a.send({ op: on ? "enable" : "disable", id: ad.id })} /> : null}
      {canAddAd(a.item) && !a.adding ? (
        <button type="button" data-no-drag onClick={() => a.setAdding(true)} className="hover:text-foreground cursor-pointer underline underline-offset-4">
          {t(copy.adAdd)}
        </button>
      ) : null}
    </>
  )
}

export function RowAdAdd({ a, isAr }: { a: RowAdState; isAr: boolean }) {
  const t = tr(isAr)
  const [budget, setBudget] = useState<Budget>(() => defaultBudget())
  if (!a.adding) return <ErrorLine error={a.error} />
  return (
    <div data-no-drag className="flex flex-col gap-2 pt-1">
      <BudgetSteppers budget={budget} limits={DEFAULT_LIMITS} isAr={isAr} disabled={a.busy} onChange={setBudget} />
      <AdMoneyLine item={a.item} budget={budget} isAr={isAr} />
      <div className="flex gap-2">
        <Pill variant="default" disabled={a.busy || budgetProblem(budget.dollars, budget.days) !== null} onClick={() => a.send({ op: "add", variantId: a.item.id, dollars: budget.dollars, days: budget.days })}>
          {t(startsNow(a.item) ? copy.adStart : copy.adAdd)}
        </Pill>
        <Pill variant="ghost" disabled={a.busy} onClick={() => a.setAdding(false)}>
          {t(copy.cancel)}
        </Pill>
      </div>
      <ErrorLine error={a.error} />
    </div>
  )
}

/** What adding the ad does with the money: a published post's ad starts at once, a scheduled one's waits for the post. kun keeps one ad a post, so a new one erases an ended one's numbers. */
export function AdMoneyLine({ item, budget, isAr }: { item: QueueItem; budget: Budget; isAr: boolean }) {
  const t = tr(isAr)
  return (
    <p className="text-muted-foreground text-xs">
      {/* The list may read the other way than the app's language: the sentence keeps its own direction, the line follows the list. */}
      <bdi>{t(startsNow(item) ? copy.adSpendsNow : copy.adSpendsLater).replace("{total}", isAr ? `\u2066${money(budget.dollars)}\u2069` : money(budget.dollars))}</bdi>
      {item.ad?.state === "ended" ? <bdi className="block">{t(copy.adReplaces)}</bdi> : null}
    </p>
  )
}
