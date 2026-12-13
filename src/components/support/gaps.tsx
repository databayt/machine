"use client"

// support — the knowledge sub's Gaps tab: the questions with no answer, the most asked first. With a chat starter, "Save an answer"
// starts the support.knowledge.record formula for the newest case of the group; without one the row only lists.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { supportGaps } from "./actions"
import { helpCopy } from "./config-help"
import { copy } from "./config"
import { FORMULA, sentence, timesAsked, type StartSupportFormula } from "./help-pure"
import { Muted, Pill, RowList } from "./parts"
import { ago } from "./view"
import { useHelp } from "./use-help"

export function GapsView({ lang, onFormula }: { lang: Locale; onFormula?: StartSupportFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, value, error } = useHelp(supportGaps)
  if (!inApp) return null
  if (!value) return <Muted>{t(error ? copy.failed : copy.loading)}</Muted>
  if (value.length === 0) return <Muted>{t(helpCopy.noGaps)}</Muted>
  const now = Date.now()
  return (
    <div dir={isAr ? "rtl" : "ltr"}>
      <RowList>
        {value.map((g) => (
          <li key={g.caseId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <span dir="auto" className="min-w-0 flex-1 text-sm">
              {g.symptom}
            </span>
            <span dir="ltr" className="text-muted-foreground text-xs tabular-nums">
              {[timesAsked(g), ago(g.lastAt, now, isAr)].filter(Boolean).join(" · ")}
            </span>
            {onFormula && <Pill onClick={() => onFormula(FORMULA.record, sentence(helpCopy.sentenceRecord, g.caseId))}>{t(helpCopy.saveAnswer)}</Pill>}
          </li>
        ))}
      </RowList>
    </div>
  )
}
