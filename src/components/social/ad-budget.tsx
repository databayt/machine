"use client"

// social — the budget of an ad as two steppers (total dollars, days), and the line that says why a budget cannot be sent. Shared by the Ads tab and the post editor.
import { MinusIcon, PlusIcon } from "lucide-react"

import { tr } from "@/components/chat/config"

import { canStepDays, canStepDollars, money, stepDays, stepDollars, type Budget } from "./ads-pure"
import { copy } from "./config"
import { Num } from "./parts"
import type { AdLimits } from "./types"

function Stepper({ label, value, onDown, onUp, canDown, canUp, down, up, disabled }: { label: string; value: string; onDown: () => void; onUp: () => void; canDown: boolean; canUp: boolean; down: string; up: string; disabled?: boolean }) {
  const btn = "bg-muted hover:bg-muted/70 grid size-6 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 disabled:cursor-default disabled:opacity-40"
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: ${down}`} disabled={disabled || !canDown} onClick={onDown} className={btn}>
        <MinusIcon className="size-3.5" aria-hidden />
      </button>
      <span className="flex min-w-14 flex-col items-center leading-tight">
        <Num className="text-sm font-medium">{value}</Num>
        <span className="text-muted-foreground text-[10px]">{label}</span>
      </span>
      <button type="button" aria-label={`${label}: ${up}`} disabled={disabled || !canUp} onClick={onUp} className={btn}>
        <PlusIcon className="size-3.5" aria-hidden />
      </button>
    </div>
  )
}

export function BudgetSteppers({ budget, onChange, limits, isAr, disabled }: { budget: Budget; onChange: (b: Budget) => void; limits: AdLimits; isAr: boolean; disabled?: boolean }) {
  const t = tr(isAr)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Stepper label={t(copy.adDollars)} value={money(budget.dollars)} down={t(copy.adDown)} up={t(copy.adUp)} disabled={disabled} canDown={canStepDollars(budget, -1, limits)} canUp={canStepDollars(budget, 1, limits)} onDown={() => onChange(stepDollars(budget, -1, limits))} onUp={() => onChange(stepDollars(budget, 1, limits))} />
      <Stepper label={t(copy.adDays)} value={String(budget.days)} down={t(copy.adDown)} up={t(copy.adUp)} disabled={disabled} canDown={canStepDays(budget, -1, limits)} canUp={canStepDays(budget, 1, limits)} onDown={() => onChange(stepDays(budget, -1, limits))} onUp={() => onChange(stepDays(budget, 1, limits))} />
    </div>
  )
}
