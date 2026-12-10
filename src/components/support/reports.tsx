"use client"

// support — the reports sub: the user reports on GitHub by where the human gate has them (open, accepted, fixing). One row each:
// repo#number, the title and its age. With a chat starter the buttons start support.report.decide (take, reject) or
// support.report.fix with the issue link in the request; without one, a button opens the issue.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { openIssue, supportReports, type ReportState } from "./actions"
import { helpCopy } from "./config-help"
import { copy } from "./config"
import { emptyReports, FORMULA, laneName, reportRef, sentence, type StartSupportFormula } from "./help-pure"
import { ErrorLine, Muted, Pill, RowList, useAction, type T } from "./parts"
import type { Report } from "./types"
import { ago } from "./view"
import { useHelp } from "./use-help"

function Row({ r, state, t, isAr, now, onFormula }: { r: Report; state: ReportState; t: T; isAr: boolean; now: number; onFormula?: StartSupportFormula }) {
  const open = useAction()
  const ref = reportRef(r)
  const go = () => void open.run(() => openIssue(r.url))
  return (
    <li className="flex min-w-0 flex-col gap-1 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span dir="ltr" className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {ref}
        </span>
        <span dir="auto" className="min-w-0 flex-1 text-sm">
          {r.title}
        </span>
        <span className="text-muted-foreground text-xs">
          {state === "open" && r.lane !== "legacy" ? `${t(laneName(r.lane))} · ` : ""}
          {ago(r.createdAt, now, isAr)}
        </span>
        <span className="flex items-center gap-2">
          {onFormula && state === "open" && (
            <>
              <Pill onClick={() => onFormula(FORMULA.decide, sentence(helpCopy.sentenceTake, ref))}>{t(helpCopy.take)}</Pill>
              <Pill variant="ghost" onClick={() => onFormula(FORMULA.decide, sentence(helpCopy.sentenceReject, ref))}>
                {t(helpCopy.reject)}
              </Pill>
            </>
          )}
          {onFormula && state === "accepted" && <Pill onClick={() => onFormula(FORMULA.fix, sentence(helpCopy.sentenceFix, ref))}>{t(helpCopy.fix)}</Pill>}
          {(!onFormula || state === "fixing") && (
            <Pill variant="ghost" disabled={open.busy} onClick={go}>
              {t(helpCopy.openReport)}
            </Pill>
          )}
        </span>
      </div>
      <ErrorLine error={open.error} />
    </li>
  )
}

export function ReportsView({ state, lang, onFormula }: { state: ReportState; lang: Locale; onFormula?: StartSupportFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, value, error } = useHelp(() => supportReports(state))
  if (!inApp) return null
  if (error && !value) return <ErrorLine error={error} />
  if (!value) return <Muted>{t(copy.loading)}</Muted>
  if (value.length === 0) return <Muted>{t(emptyReports(state))}</Muted>
  const now = Date.now()
  return (
    <div dir={isAr ? "rtl" : "ltr"}>
      <RowList>
        {value.map((r) => (
          <Row key={reportRef(r)} r={r} state={state} t={t} isAr={isAr} now={now} onFormula={onFormula} />
        ))}
      </RowList>
    </div>
  )
}
