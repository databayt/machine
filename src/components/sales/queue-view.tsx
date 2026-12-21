"use client"

// sales — Outreach > Queue: the brand behind a select (Hogwarts first), then one of its lanes. The brands and lanes are the Docs tree's own
// (docs/stations/department/sales-outreach-queue), so the two never differ. A lane with records shows them; one without says where it stands.
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { QUEUE_BRANDS } from "../docs/stations/department/sales-outreach-queue"
import { Muted } from "../support/parts"
import { CrmBoard } from "./crm-board"
import { FundingView } from "./funding-view"
import { LaneFacts } from "./lane-facts"
import { laneCopy } from "./lanes-config"
import { laneOf } from "./lanes-pure"
import { MkanView } from "./mkan-view"
import type { Owner } from "./owners"
import type { JobSpec } from "./jobs"
import { laneBody, programsOf, queueBrandOf, type QueueBrand } from "./queue-pure"
import { QueueSchools } from "./queue-schools"
import { useLanes } from "./use-lanes"
import type { StartFormula } from "./row-actions"
import type { SalesState } from "./types"

type Props = { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; /** The repo picked under the card: the queue opens on its brand. */ repo: string; onChange: () => void; onFormula?: StartFormula; /** The department's jobs, for a job lane's switch. */ jobs?: JobSpec[] }

export function QueueView({ state, names, owners, lang, repo, onChange, onFormula, jobs }: Props) {
  const t = tr(lang === "ar")
  const [pickedBrand, setBrand] = useState<QueueBrand | null>(null)
  const [pickedLane, setLane] = useState<string | null>(null)
  // Another repo under the card is another brand: the picks drop.
  useEffect(() => {
    setBrand(null)
    setLane(null)
  }, [repo])
  const brand = QUEUE_BRANDS.find((b) => b.id === (pickedBrand ?? queueBrandOf(repo))) ?? QUEUE_BRANDS[0]
  const lane = brand.audiences.find((a) => a.id === pickedLane) ?? brand.audiences[0]
  const body = laneBody(brand.id, lane.id)
  const lanes = useLanes()
  const facts = laneOf(lanes, brand.id, lane.id)

  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      <NativeSelect size="sm" aria-label={t({ en: "Brand", ar: "العلامة" })} value={brand.id} onChange={(e) => (setBrand(e.target.value as QueueBrand), setLane(null))}>
        {QUEUE_BRANDS.map((b) => (
          <NativeSelectOption key={b.id} value={b.id}>
            {t(b.title)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Pills label={t({ en: "Lane", ar: "المسار" })} items={brand.audiences.map((a) => ({ id: a.id, label: t(a.title), flag: laneOf(lanes, brand.id, a.id)?.stalled ? t(laneCopy.stalled) : undefined }))} picked={lane.id} onPick={setLane} />
      {facts ? <LaneFacts row={facts} lang={lang} jobs={jobs} /> : null}
      {body === "schools" ? <QueueSchools state={state} names={names} owners={owners} lang={lang} onChange={onChange} /> : null}
      {body === "sponsors" || body === "funding" ? <FundingView key={`${brand.id}-${body}`} lang={lang} only={(all) => programsOf(all, brand.id, body)} /> : null}
      {body === "tenants" ? <CrmBoard repo="mkan" sub="leads" lang={lang} onFormula={onFormula} fixed /> : null}
      {body === "businesses" ? <CrmBoard repo="kun" sub="leads" lang={lang} onFormula={onFormula} fixed /> : null}
      {body === "brokers" ? <MkanView feed="brokers" lang={lang} /> : null}
      {body === "none" ? (
        <div className="flex flex-col gap-1">
          <p dir="auto">{t(lane.lead)}</p>
          <Muted className="text-xs">{t(lane.state)}</Muted>
        </div>
      ) : null}
    </div>
  )
}

function Pills({ label, items, picked, onPick }: { label: string; items: { id: string; label: string; /** Said aloud for a lane that is stalled. */ flag?: string }[]; picked: string; onPick: (id: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={label}>
      {items.map((x) => (
        <Button key={x.id} type="button" role="tab" aria-selected={x.id === picked} size="sm" variant={x.id === picked ? "secondary" : "ghost"} className={cn("h-7 rounded-full px-3 text-xs", x.id === picked ? "text-foreground font-semibold" : "text-muted-foreground font-normal")} onClick={() => onPick(x.id)}>
          {x.label}
          {x.flag ? <span role="img" aria-label={x.flag} title={x.flag} className="bg-destructive ms-1.5 inline-block size-1.5 rounded-full" /> : null}
        </Button>
      ))}
    </div>
  )
}
