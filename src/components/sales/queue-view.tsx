"use client"

// sales — Outreach > Queue: the lanes of the repo picked under the card, in one row, then the picked lane. The brands and lanes are the Docs tree's own
// (docs/stations/department/sales-outreach-queue), so the two never differ. A lane with records shows them; one without says where it stands.
// A lane's sender, last progress, next step and switch are in Sending (out-lanes).
import { useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { CrmBoard } from "./crm-board"
import { FundingView } from "./funding-view"
import { LanePills } from "./lane-pills"
import { MkanView } from "./mkan-view"
import type { Owner } from "./owners"
import { queueLanes } from "./queue-lanes"
import { laneBody, programsOf } from "./queue-pure"
import { QueueSchools } from "./queue-schools"
import { useLanes } from "./use-lanes"
import type { StartFormula } from "./row-actions"
import type { SalesState } from "./types"

type Props = { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; /** The repo picked under the card: the queue is its brand's, with no second select. */ repo: string; onChange: () => void; onFormula?: StartFormula }

export function QueueView({ state, names, owners, lang, repo, onChange, onFormula }: Props) {
  const t = tr(lang === "ar")
  const [picked, setPicked] = useState<string | null>(null)
  // Another repo under the card is another brand: the pick drops.
  useEffect(() => setPicked(null), [repo])
  const known = useLanes()
  const lanes = useMemo(() => queueLanes(repo, known), [repo, known])
  const { key, brand, lane } = lanes.find((l) => l.key === picked) ?? lanes[0]
  const body = laneBody(brand.id, lane.id)

  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      <LanePills lanes={lanes} picked={key} onPick={setPicked} isAr={lang === "ar"} t={t} />
      {body === "schools" ? <QueueSchools state={state} names={names} owners={owners} lang={lang} onChange={onChange} /> : null}
      {body === "sponsors" || body === "funding" ? <FundingView key={`${brand.id}-${body}`} lang={lang} only={(all) => programsOf(all, brand.id, body)} /> : null}
      {body === "tenants" ? <CrmBoard repo="mkan" sub="leads" lang={lang} onFormula={onFormula} fixed /> : null}
      {body === "businesses" ? <CrmBoard repo="kun" sub="leads" lang={lang} onFormula={onFormula} fixed /> : null}
      {body === "brokers" ? <MkanView feed="brokers" lang={lang} queue /> : null}
      {body === "none" ? (
        <div className="flex flex-col gap-1">
          <p dir="auto">{t(lane.lead)}</p>
          <Muted className="text-xs">{t(lane.state)}</Muted>
        </div>
      ) : null}
    </div>
  )
}
