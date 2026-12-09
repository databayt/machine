"use client"

// sales — the open schools of the CRM, grouped by stage.
import { useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Card, ErrorLine, Muted, type T } from "../support/parts"
import { salesPipeline } from "./actions"
import { groupByStage } from "./board"
import { copy } from "./config"
import { Num } from "./parts"
import { RowActions, type StartFormula } from "./row-actions"
import { errorText } from "./show"
import type { Company } from "./types"

/** "WARM" → "Interested": a CRM stage in a sales lead's words, the raw value when there is none. */
function stageWord(stage: string, t: T): string {
  const w = copy.stageWords[stage.toLowerCase() as keyof typeof copy.stageWords]
  return w ? t(w) : stage
}

// --- pipeline ---------------------------------------------------------------------------------

export function PipelineView({ lang, onFormula }: { lang: Locale; onFormula?: StartFormula }) {
  const t = tr(lang === "ar")
  const [companies, setCompanies] = useState<Company[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    salesPipeline().then(
      (list) => live && (setCompanies(list), setError(null)),
      (e) => live && setError(errorText(e)),
    )
    return () => {
      live = false
    }
  }, [round])
  if (error) return <ErrorLine error={`${t(copy.crmFailed)} ${error}`} />
  if (!companies) return <Muted>{t(copy.loading)}</Muted>
  if (companies.length === 0) return <Muted>{t(copy.noPipeline)}</Muted>
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {groupByStage(companies).map((g) => (
        <li key={g.stage} className="min-w-0">
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{stageWord(g.stage, t)}</span>
              <Num className="text-muted-foreground text-sm">{g.companies.length}</Num>
            </div>
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm">
              {g.companies.map((c) => (
                <li key={c.id} className="flex flex-col gap-1 py-1">
                  <span dir="auto" className="truncate">
                    {c.name || c.id.slice(0, 8)}
                  </span>
                  {c.owner ? (
                    <span dir="auto" className="text-muted-foreground truncate text-xs">
                      {c.owner}
                    </span>
                  ) : null}
                  <RowActions companyId={c.id} t={t} size="small" onChange={() => setRound((n) => n + 1)} onFormula={onFormula} />
                </li>
              ))}
            </ul>
          </Card>
        </li>
      ))}
    </ul>
  )
}
