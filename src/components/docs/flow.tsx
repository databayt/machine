"use client"

// docs/flow — a flowchart for the guide, drawn in HTML so it follows the reading direction by itself. It fills the strip's height
// in layers: a step that stands alone is one tall card, and a question (`ask`, semibold) is a tall card with one row per answer
// beside it. Every line leaves and arrives near the top of a card, so no line has to fork or meet: an answer that goes on simply
// runs into the next tall card. The code that does a step is its `title`; a dot marks a gap or a plan, an end or a failure.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import type { FlowStep, Status } from "./config"

const WORDS: Record<Status, { en: string; ar: string; dot: string }> = {
  works: { en: "works", ar: "يعمل", dot: "bg-green-600" },
  gap: { en: "gap", ar: "ثغرة", dot: "bg-amber-500" },
  planned: { en: "planned", ar: "مخطط", dot: "bg-zinc-400" },
}

const LINE = "bg-muted-foreground/50"

/** A small status dot with its word as the label; the card list shows the word beside it, the flow only the dot. */
export function StatusDot({ status, lang, word }: { status: Status; lang: Locale; word?: boolean }) {
  const s = WORDS[status]
  const label = lang === "ar" ? s.ar : s.en
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={label}>
      <span role="img" aria-label={label} className={cn("size-2 shrink-0 rounded-full", s.dot)} />
      {word && label}
    </span>
  )
}

/** A line along the row, level with a card's first line of text, its head at the end side. `grow`: it reaches as far as the next layer. */
function Arrow({ label, grow }: { label?: string; grow?: boolean }) {
  return (
    <div className={cn("relative h-[27px] shrink-0 self-start", label ? "w-24" : "w-8", grow && "min-w-8 grow")} aria-hidden={!label}>
      {label && <span className="absolute inset-x-1 bottom-1 text-center text-xs leading-tight text-muted-foreground">{label}</span>}
      <div className="absolute inset-x-0 bottom-0 flex h-0 items-center">
        <div className={cn("h-px grow", LINE)} />
        <div className="size-0 border-y-[4px] border-s-[5px] border-y-transparent border-s-muted-foreground/60" />
      </div>
    </div>
  )
}

function Box({ step, lang }: { step: FlowStep; lang: Locale }) {
  const t = tr(lang === "ar")
  const dot = step.kind === "end" ? "bg-green-600" : step.kind === "fail" ? "bg-red-600" : ""
  const state = step.status && step.status !== "works" ? step.status : null
  return (
    <div title={step.code} className={cn("flex w-52 shrink-0 items-start gap-2 rounded-2xl border border-foreground/15 p-4 text-sm leading-snug", step.kind === "ask" && "font-semibold")}>
      {dot && <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot)} />}
      <span className="min-w-0 grow">{t(step.text)}</span>
      {state && <StatusDot status={state} lang={lang} />}
    </div>
  )
}

/** How many rows a sequence needs: its tallest question, counting the questions under each answer. Rows share the height by it. */
export const rows = (steps: FlowStep[]): number => Math.max(1, ...steps.map((s) => (s.branches ?? []).reduce((n, b) => n + rows(b.steps), 0)))

/** `joined`: something follows this sequence, so a line runs on from its last card into the next layer. */
function Sequence({ steps, lang, joined = false }: { steps: FlowStep[]; lang: Locale; joined?: boolean }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex grow items-stretch">
      {steps.map((step, i) => {
        const last = i === steps.length - 1
        const follows = joined || !last
        if (step.branches?.length)
          return (
            <div key={i} className="flex grow items-stretch">
              <Box step={step} lang={lang} />
              <div className="flex grow flex-col gap-4">
                {step.branches.map((b, k) => (
                  <div key={k} className="flex items-stretch" style={{ flex: `${rows(b.steps)} 0 auto` }}>
                    <Arrow label={t(b.label)} />
                    <Sequence steps={b.steps} lang={lang} joined={follows} />
                  </div>
                ))}
              </div>
            </div>
          )
        const ends = step.kind === "end" || step.kind === "fail"
        return (
          <div key={i} className={cn("flex items-stretch", last && "grow")}>
            <Box step={step} lang={lang} />
            {follows && !ends && <Arrow grow={last} />}
          </div>
        )
      })}
    </div>
  )
}

export function Flow({ flow, lang }: { flow: FlowStep[]; lang: Locale }) {
  return (
    // With no question there is nothing to stack: the cards keep the stations' height instead of standing empty to the floor.
    <div className={cn("flex w-max", rows(flow) > 1 ? "min-h-full" : "min-h-80")}>
      <Sequence steps={flow} lang={lang} />
    </div>
  )
}
