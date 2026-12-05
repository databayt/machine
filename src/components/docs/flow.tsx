// docs/flow — a flowchart and a solution-tracking table for the guide, drawn in HTML so it reflows and follows RTL.
// A sequence runs top to bottom; a question (`ask`) opens one labelled column per answer; columns that do not end meet
// again under the question. Each box can name the code that does it and whether that works today.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import type { FlowStep, Status, Track } from "./config"

const STATUS: Record<Status, { en: string; ar: string; dot: string }> = {
  works: { en: "works", ar: "يعمل", dot: "bg-green-600 dark:bg-green-400" },
  gap: { en: "gap", ar: "ثغرة", dot: "bg-amber-500 dark:bg-amber-400" },
  planned: { en: "planned", ar: "مخطط", dot: "bg-zinc-400" },
}

const BOX: Record<FlowStep["kind"], string> = {
  start: "rounded-full bg-[#1240e0] text-white dark:bg-[#5b7cff]",
  step: "rounded-md border bg-background",
  ask: "rounded-md border-2 border-[#1240e0] bg-[#eef2ff] dark:border-[#5b7cff] dark:bg-[#131a33]",
  end: "rounded-full border-2 border-green-600 bg-background dark:border-green-400",
  fail: "rounded-full border-2 border-red-600 bg-background dark:border-red-400",
}

function Badge({ status, lang }: { status: Status; lang: Locale }) {
  const s = STATUS[status]
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <span className={cn("size-2 rounded-full", s.dot)} aria-hidden />
      {lang === "ar" ? s.ar : s.en}
    </span>
  )
}

function Arrow({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center" aria-hidden={!label}>
      <div className="h-3 w-px bg-muted-foreground/60" />
      {label && <span className="px-1 text-center text-xs font-medium text-[#1240e0] dark:text-[#5b7cff]">{label}</span>}
      <div className="h-3 w-px bg-muted-foreground/60" />
      <div className="size-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-muted-foreground/60" />
    </div>
  )
}

function Box({ step, lang }: { step: FlowStep; lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <div className={cn("flex w-full max-w-[340px] flex-col items-center gap-1 px-3 py-2 text-center text-sm leading-snug", BOX[step.kind])}>
      <span className={step.kind === "ask" ? "font-semibold" : undefined}>{t(step.text)}</span>
      {(step.code || step.status) && (
        <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
          {step.code && (
            <code dir="ltr" className={cn("font-mono text-[11px]", step.kind === "start" ? "text-[#dfe6ff]" : "text-muted-foreground")}>
              {step.code}
            </code>
          )}
          {step.status && <Badge status={step.status} lang={lang} />}
        </span>
      )}
    </div>
  )
}

const terminal = (s: FlowStep) => s.kind === "end" || s.kind === "fail"

function Sequence({ steps, lang }: { steps: FlowStep[]; lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex w-full flex-col items-center">
      {steps.map((step, i) => (
        <div key={i} className="flex w-full flex-col items-center">
          {i > 0 && <Arrow />}
          <Box step={step} lang={lang} />
          {step.branches && (() => {
            const n = step.branches.length
            // The fork and join bars run from the centre of the first column to the centre of the last.
            const bar = { marginInline: `${50 / n}%` }
            const joins = i < steps.length - 1 && step.branches.some((b) => b.steps.length > 0 && !terminal(b.steps[b.steps.length - 1]))
            return (
              <div className="flex w-full flex-col" style={{ minWidth: n * 170 }}>
                <div className="mx-auto h-3 w-px bg-muted-foreground/60" aria-hidden />
                {n > 1 && <div className="border-t border-muted-foreground/60" style={bar} aria-hidden />}
                <div className="grid w-full gap-3" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                  {step.branches.map((b, k) => {
                    const open = b.steps.length > 0 && !terminal(b.steps[b.steps.length - 1])
                    return (
                      <div key={k} className="flex flex-col items-center">
                        <Arrow label={t(b.label)} />
                        <Sequence steps={b.steps} lang={lang} />
                        {joins && <div className={cn("mt-auto w-px", open ? "h-4 bg-muted-foreground/60" : "h-0")} aria-hidden />}
                      </div>
                    )
                  })}
                </div>
                {joins && n > 1 && <div className="border-t border-muted-foreground/60" style={bar} aria-hidden />}
              </div>
            )
          })()}
        </div>
      ))}
    </div>
  )
}

export function Flow({ flow, lang }: { flow: FlowStep[]; lang: Locale }) {
  return (
    <figure className="overflow-x-auto bg-[#eef2ff]/60 px-3 py-5 sm:px-6 dark:bg-[#131a33]/60">
      <Sequence steps={flow} lang={lang} />
    </figure>
  )
}

export function TrackTable({ rows, lang }: { rows: Track[]; lang: Locale }) {
  const t = tr(lang === "ar")
  const head = lang === "ar" ? ["السلوك", "الكود", "الحال"] : ["Behaviour", "Code", "Status"]
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-start text-muted-foreground">
            {head.map((h) => (
              <th key={h} className="py-2 pe-4 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.text.en} className="border-b align-top">
              <td className="py-2 pe-4 leading-snug">{t(r.text)}</td>
              <td className="py-2 pe-4">
                <code dir="ltr" className="font-mono text-xs text-muted-foreground">
                  {r.code}
                </code>
              </td>
              <td className="py-2 whitespace-nowrap">
                <Badge status={r.status} lang={lang} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
