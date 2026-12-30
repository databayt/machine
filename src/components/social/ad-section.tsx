"use client"

// social — the "Ad" section of the post editor, for a post with a video (kun's `adEligible`), always shown under the card. No ad yet: the budget steppers (default $2 a day for 3 days) and Add ad. An ad: its
// switch (running or paused ads), the steppers with Save, and Remove. Every change is asked of kun, then the queue is read again; kun's sentence is shown when it refuses.
import { useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import { Switch } from "@/components/ui/switch"
import { useAction } from "@/lib/use-action"
import { cn } from "@/lib/utils"

import { ErrorLine, Pill } from "../support/parts"
import { socialAdsOp } from "./actions"
import { BudgetSteppers } from "./ad-budget"
import { adProblemText } from "./ads"
import { adBlock, budgetProblem, canEditBudget, canSwitch, DEFAULT_LIMITS, defaultBudget, money, sameBudget, startsNow, type Budget } from "./ads-pure"
import { copy } from "./config"
import { Chip, Num } from "./parts"
import { AdMoneyLine } from "./queue-row-ad"
import type { QueueItem } from "./types"
import type { AdOp } from "./types"

export function AdSection({ item, reload, asked, isAr }: { item: QueueItem; reload: () => Promise<void>; /** "Ad" was picked in the post's menu: the section comes into view and is tinted, or says why there can be none. */ asked: boolean; isAr: boolean }) {
  const t = tr(isAr)
  const act = useAction()
  const ad = item.ad && item.ad.state !== "ended" ? item.ad : null
  const [draft, setDraft] = useState<Budget | null>(null)
  const [confirm, setConfirm] = useState(false)
  const limits = DEFAULT_LIMITS
  const at = useRef<HTMLElement>(null)
  useEffect(() => {
    if (asked) at.current?.scrollIntoView({ block: "nearest" })
  }, [asked])
  const budget = draft ?? (ad ? { dollars: ad.dollars, days: ad.days } : defaultBudget(limits))
  const problem = budgetProblem(budget.dollars, budget.days, limits)
  const send = (op: AdOp, after?: () => void) =>
    void act.run(async () => {
      try {
        await socialAdsOp(op)
        after?.()
      } finally {
        await reload()
      }
    })

  if (!item.adEligible && !ad) {
    // A waiting video always says what comes first; the other reasons are said when the ad is asked for.
    const why = adBlock(item) ?? "video"
    if (!asked && why !== "schedule") return null
    return (
      <p ref={at as React.Ref<HTMLParagraphElement>} role="status" className="text-muted-foreground border-foreground/10 border-t pt-3 text-xs">
        {t(copy.adBlocks[why])}
      </p>
    )
  }
  return (
    <section ref={at} aria-label={t(copy.adSection)} className={cn("flex flex-col gap-2 transition-colors", asked ? "bg-muted rounded-xl p-3" : "border-foreground/10 border-t pt-3")}>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-xs">{t(copy.adSection)}</span>
        {ad ? <Chip tone={ad.state === "active" ? "ok" : ad.state === "failed" ? "fail" : "run"}>{t(copy.adStates[ad.state])}</Chip> : null}
        {ad ? (
          <Num className="text-muted-foreground text-xs">
            {money(ad.spent)} / {money(ad.dollars)}
          </Num>
        ) : null}
        {ad && canSwitch(ad.state) ? <Switch className="ms-auto" checked={ad.state === "active"} busy={act.busy} aria-label={t(ad.state === "active" ? copy.adOn : copy.adOff)} onCheckedChange={(on) => send({ op: on ? "enable" : "disable", id: ad.id })} /> : null}
      </div>
      {ad?.state === "planned" ? <p className="text-muted-foreground text-xs">{t(copy.adWaits)}</p> : null}
      {!ad || canEditBudget(ad.state) ? (
        <div className="flex flex-wrap items-center gap-3">
          <BudgetSteppers budget={budget} limits={limits} isAr={isAr} disabled={act.busy} onChange={setDraft} />
          {!ad ? (
            <Pill variant="default" disabled={act.busy || problem !== null} onClick={() => send({ op: "add", variantId: item.id, dollars: budget.dollars, days: budget.days }, () => setDraft(null))}>
              {t(startsNow(item) ? copy.adStart : copy.adAdd)}
            </Pill>
          ) : draft && !sameBudget(draft, { dollars: ad.dollars, days: ad.days }) ? (
            <Pill variant="default" disabled={act.busy || problem !== null} onClick={() => send({ op: "budget", id: ad.id, dollars: budget.dollars, days: budget.days }, () => setDraft(null))}>
              {t(copy.adSave)}
            </Pill>
          ) : null}
        </div>
      ) : null}
      {!ad ? <AdMoneyLine item={item} budget={budget} isAr={isAr} /> : null}
      {problem && draft ? <p className="text-destructive text-xs">{adProblemText(problem, limits, isAr)}</p> : null}
      {ad ? (
        confirm ? (
          <div className="bg-muted/50 flex flex-col gap-2 rounded-xl p-3">
            <p className="text-sm">
              {t(copy.adRemoveTitle)} <span className="text-muted-foreground">{t(copy.adRemoveHint)}</span>
            </p>
            <div className="flex gap-2">
              <Pill variant="ghost" disabled={act.busy} onClick={() => setConfirm(false)}>
                {t(copy.cancel)}
              </Pill>
              <Pill variant="default" disabled={act.busy} onClick={() => send({ op: "remove", id: ad.id }, () => setConfirm(false))}>
                {t(copy.adRemove)}
              </Pill>
            </div>
          </div>
        ) : (
          <div>
            <Pill variant="ghost" disabled={act.busy} onClick={() => setConfirm(true)}>
              {t(copy.adRemove)}
            </Pill>
          </div>
        )
      ) : null}
      <ErrorLine error={act.error} />
    </section>
  )
}
