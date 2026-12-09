"use client"

// report — the optional details: steps, expected, actual and a severity hint, folded away until asked for.
import { ChevronDown } from "lucide-react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"

import type { ReportDict, ReportDictKey } from "./dictionary"
import { REPORT_LIMITS, REPORT_SEVERITIES, type ReportSeverity } from "./limits"

interface DetailsProps {
  t: ReportDict
  steps: string
  setSteps: (v: string) => void
  expected: string
  setExpected: (v: string) => void
  actual: string
  setActual: (v: string) => void
  severity: ReportSeverity | ""
  setSeverity: (v: ReportSeverity | "") => void
}

export function DetailsFields({ t, steps, setSteps, expected, setExpected, actual, setActual, severity, setSeverity }: DetailsProps) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/details flex w-full items-center justify-between gap-2 text-start text-sm">
        {t.addDetails}
        <ChevronDown
          className="size-4 transition-transform group-data-panel-open/details:rotate-180"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-3 flex flex-col gap-3">
          <Textarea
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            maxLength={REPORT_LIMITS.steps}
            placeholder={`${t.reproLabel}: ${t.reproPlaceholder}`}
            aria-label={t.reproLabel}
          />
          <Textarea
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            maxLength={REPORT_LIMITS.expected}
            placeholder={t.expectedLabel}
            aria-label={t.expectedLabel}
          />
          <Textarea
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            maxLength={REPORT_LIMITS.actual}
            placeholder={t.actualLabel}
            aria-label={t.actualLabel}
          />
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t.severityLabel}
            <NativeSelect
              className="w-full font-normal"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as ReportSeverity | "")}
            >
              <NativeSelectOption value="">{t.severityNone}</NativeSelectOption>
              {REPORT_SEVERITIES.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {t[`severity${s[0]!.toUpperCase()}${s.slice(1)}` as ReportDictKey]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
