"use client"

// setup — the doctor's verdict beside the Settings pages: its level, the failing steps, the rest in a dialog.
import { useState } from "react"
import Link from "next/link"

import type { Locale } from "@/components/local/config"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

import { APP_STAGES } from "../apps/registry"
import { doctorCopy, pick } from "./config"
import { levelShort, levelText } from "./level"
import { quiet } from "./parts"
import type { GateView, StepView } from "./types"

const showMore = { en: "Show more", ar: "اعرض المزيد" }
/** Missing steps listed in the doctor card itself; more open in a dialog. */
const PREVIEW = 3

/** Where a step lives: Plugins owns the app stages, Setup the rest. */
export function stepHref(lang: string, step: { id: string; stage: string } | undefined, id: string): string {
  if (step && APP_STAGES.includes(step.stage)) return `/${lang}/plugins/?item=${encodeURIComponent(id)}`
  const stage = step?.stage
  return stage ? `/${lang}/setup/?stage=${encodeURIComponent(stage)}&step=${encodeURIComponent(id)}` : `/${lang}/setup/`
}

/** The doctor's level with its words and dot, then the failing steps (core first, then extras), each linking to its page. */
export function DoctorCard({
  lang,
  gate,
  steps,
}: {
  lang: Locale
  gate: GateView
  steps: StepView[]
}) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const [open, setOpen] = useState(false)
  const n = gate.failing.length
  // The count alone ("2 extras missing", "Ready"): the verdict words are dropped (Abdout, 2026-12-02).
  const title = levelShort(gate, isAr)
  const hint = gate.level === "unknown" ? t(doctorCopy.checkingHint) : gate.level === "green" ? t(doctorCopy.readyHint) : gate.level === "orange" ? t(doctorCopy.orangeHint) : t(doctorCopy.leftHint)
  const tag = (id: string) => (gate.coreFailing.includes(id) ? t(doctorCopy.core) : t(doctorCopy.extra))
  const row = (id: string) => {
    const step = steps.find((s) => s.id === id)
    return (
      <li key={id} className="flex items-center justify-between gap-3 py-2">
        <Link href={stepHref(lang, step, id)} onClick={() => setOpen(false)} className="min-w-0 truncate underline-offset-4 hover:underline">
          {step ? pick(step.title, isAr, id) : id}
        </Link>
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {step?.status === "human" && <span className="text-amber-600">{t(doctorCopy.needsYou)}</span>}
          {tag(id)}
        </span>
      </li>
    )
  }
  return (
    <div className="flex h-full flex-col rounded-2xl bg-background p-4" data-gate={gate.level}>
      <p className={cn("text-xl font-semibold", levelText[gate.level])}>{title}</p>
      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{hint}</p>
      {/* The first few missing steps in the card; the rest behind Show more. */}
      {n > 0 && <ul className="mt-3 divide-y divide-border text-sm">{gate.failing.slice(0, PREVIEW).map(row)}</ul>}
      {n > PREVIEW && (
        <div className="mt-auto pt-4">
          <button className={quiet} onClick={() => setOpen(true)}>
            {t(showMore)} <span dir="ltr" className="tabular-nums">({n - PREVIEW})</span>
          </button>
        </div>
      )}

      {/* The failing steps (core first, then extras), each linking to its page: the detail behind the card. */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir={isAr ? "rtl" : "ltr"}>
          <DialogTitle className={levelText[gate.level]}>{title}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">{hint}</DialogDescription>
          <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto text-sm">
            {gate.failing.map(row)}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  )
}
