"use client"

// sales — the Funding view: the wave of ten first, then every eligible program, then those still to review.
// Bare: no title, no toolbar. A row is the name over its chips, an icon to open the apply link and one to move the status.
import { useState } from "react"
import { ChevronDownIcon, ChevronUpIcon, ExternalLinkIcon, ListChecksIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, useAction, word, type T } from "../support/parts"
import { openUrl, salesFunding, salesFundingWatch, setFundingStatus } from "./actions"
import { copy } from "./config"
import { FUNDING_STATUSES, dayText, deadlineInfo, fundingSections, isUrgent, openLink } from "./funding"
import { LaneQueue } from "./lane-queue"
import { errorText } from "./show"
import type { FundingProgram, FundingState } from "./types"
import { useKept } from "./use-kept"
import { Num } from "./parts"

/** Loads the board now; Rust reads it again every minute while this window holds the lease and sends it when it changed. A
 *  failed read keeps the last good one and says why. */
function useFunding() {
  const { value, error, reload } = useKept<FundingState>({ event: "sales-funding://live", read: salesFunding, watch: salesFundingWatch, enabled: true })
  return { state: value, error, reload }
}

const chip = "bg-muted text-muted-foreground inline-flex items-center rounded-full px-2 py-0.5 text-[11px] leading-none"

function Row({ p, t, now, onChange }: { p: FundingProgram; t: T; now: Date; onChange: () => void }) {
  const act = useAction()
  const d = deadlineInfo(p.deadline, now)
  const link = openLink(p)
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-sm font-medium" title={p.name}>
            {p.name}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className={chip}>{word(copy.fundingType, p.type, t)}</span>
            <span className={cn(chip, p.status === "ACCEPTED" || p.status === "CLAIMED" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : p.status === "REJECTED" ? "bg-red-500/15 text-red-700 dark:text-red-400" : "")}>
              {word(copy.fundingStatus, p.status, t)}
            </span>
            <span className={cn("text-xs", isUrgent(d) ? "font-medium text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
              {d.kind === "rolling" ? (
                t(copy.rolling)
              ) : (
                <>
                  <Num>{dayText(p.deadline ?? "")}</Num>
                  {d.kind === "past" ? ` · ${t(copy.overdue)}` : d.kind === "soon" ? <> · <Num>{d.days}</Num> {t(copy.daysLeft)}</> : null}
                </>
              )}
            </span>
            {p.rung !== null ? (
              <span className="text-muted-foreground text-xs">
                {t(copy.rung)} <Num>{p.rung}</Num>
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {link ? (
            <Button type="button" size="icon" variant="ghost" className="size-7 rounded-full" aria-label={t(copy.openApply)} title={t(copy.openApply)} disabled={act.busy} onClick={() => void act.run(() => openUrl(link))}>
              <ExternalLinkIcon className="size-4" aria-hidden />
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="icon" variant="ghost" className="size-7 rounded-full" aria-label={t(copy.moveStatus)} title={t(copy.moveStatus)} disabled={act.busy}>
                <ListChecksIcon className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[120]">
              {FUNDING_STATUSES.map((s) => (
                <DropdownMenuItem
                  key={s}
                  disabled={s === p.status}
                  onSelect={() =>
                    void act.run(async () => {
                      await setFundingStatus(p.id, s)
                      onChange()
                    })
                  }
                >
                  {word(copy.fundingStatus, s, t)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <ErrorLine error={act.error} />
    </div>
  )
}

function Section({ label, count, programs, t, now, onChange, fold }: { label: string; count: number; programs: FundingProgram[]; t: T; now: Date; onChange: () => void; fold?: boolean }) {
  const [open, setOpen] = useState(!fold)
  if (count === 0) return null
  return (
    <section className="flex flex-col gap-2">
      {fold ? (
        <button type="button" className="text-muted-foreground flex items-center gap-1 text-xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span>{label}</span>
          <Num>{count}</Num>
          {open ? <ChevronUpIcon className="size-3" aria-hidden /> : <ChevronDownIcon className="size-3" aria-hidden />}
        </button>
      ) : (
        <p className="text-muted-foreground flex items-center gap-1 text-xs">
          <span>{label}</span>
          <Num>{count}</Num>
        </p>
      )}
      {open ? (
        <ul className="divide-foreground/10 flex flex-col divide-y">
          {programs.map((p) => (
            <li key={p.id} className="py-2 first:pt-0 last:pb-0">
              <Row p={p} t={t} now={now} onChange={onChange} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

/** The pure screen: a state in, the three sections and the wave's scorecard out. */
export function FundingBoard({ state, lang, onChange, only }: { state: FundingState; lang: Locale; onChange: () => void; /** Narrows the board to one lane's programmes. */ only?: (programs: FundingProgram[]) => FundingProgram[] }) {
  const t = tr(lang === "ar")
  const now = new Date()
  const programs = only ? only(state.programs) : state.programs
  const s = fundingSections(programs)
  const score = state.scorecard
  if (programs.length === 0) return <Muted>{t(copy.noFunding)}</Muted>
  return (
    <div className="flex flex-col gap-4">
      {state.wave && !only ? (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>
            <Num>{state.wave.id}</Num> · {state.wave.approved ? `${t(copy.waveApproved)} ${state.wave.approved.by}` : t(copy.waveWaiting)}
          </span>
          <span>
            {t(copy.scoreSubmitted)} <Num>{score.submitted}</Num> · {t(copy.scoreInterview)} <Num>{score.interview}</Num> · {t(copy.scoreAccepted)} <Num>{score.accepted}</Num> · {t(copy.scoreClaimed)} <Num>{score.claimed}</Num>
          </span>
        </p>
      ) : null}
      <Section label={t(copy.thisWave)} count={s.wave.length} programs={s.wave} t={t} now={now} onChange={onChange} />
      <Section label={t(copy.allEligible)} count={s.eligible.length} programs={s.eligible} t={t} now={now} onChange={onChange} />
      <Section label={t(copy.toReview)} count={s.review.length} programs={s.review} t={t} now={now} onChange={onChange} fold />
    </div>
  )
}

export function FundingView({ lang, only }: { lang: Locale; only?: (programs: FundingProgram[]) => FundingProgram[] }) {
  const t = tr(lang === "ar")
  const { state, error, reload } = useFunding()
  if (!state) return error ? <ErrorLine error={`${t(copy.fundingFailed)} ${error}`} /> : <Muted>{t(copy.loading)}</Muted>
  const onChange = () => void reload()
  const board = <FundingBoard state={state} lang={lang} only={only} onChange={onChange} />
  // One lane of the Queue: its programmes as slides, in the board's own order, and the board behind "config queue".
  const s = fundingSections(only ? only(state.programs) : [])
  const queued = [...s.wave, ...s.eligible, ...s.review]
  return (
    <>
      {error ? <ErrorLine error={`${t(copy.fundingFailed)} ${error}`} /> : null}
      {only && queued.length > 0 ? (
        <LaneQueue items={queued} keyOf={(p) => p.id} lang={lang} render={(p) => <Row p={p} t={t} now={new Date()} onChange={onChange} />}>
          {board}
        </LaneQueue>
      ) : (
        board
      )}
    </>
  )
}
