"use client"

// The plan of the banner's issue: its steps as a checklist, then the tools, skills, agents, words and
// settings that go with it. One white card, the issue cards' style. Nothing here sends or runs anything:
// a skill or keyword only fills the chat box, as the keyword cloud does.
import { useState } from "react"
import Link from "next/link"
import { CheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { copy as longCopy } from "../long/config"
import { errorLine, nextPhase, progressText, runAction, runRef, runState, stateText, type Phase } from "../long/pure"
import type { LongRun } from "../long/types"
import { copy, promptHref } from "./config"
import { dueShort, type ConfigKey, type IssuePlan } from "./plan-pure"
import { Dot } from "./ui"

/** A long list is cut here; the rest is counted, not drawn. */
const MAX_STEPS = 8

const word = "inline-flex min-h-7 items-center rounded-sm text-base text-foreground/80 outline-none transition-colors focus-visible:underline focus-visible:underline-offset-4"
const link = `${word} hover:text-foreground`

const configLabel: Record<ConfigKey, keyof typeof copy> = {
  data: "cfgData",
  repos: "cfgRepos",
  due: "cfgDue",
  points: "cfgPoints",
  record: "cfgRecord",
  gate: "cfgGate",
}

/** What the card's long-run line can do; each call resolves when kun has answered, and rejects with one line. */
export interface LongControl {
  /** The run for this card's issue, when there is one: its line replaces the "Go long" button. */
  run: LongRun | null
  /** The button is offered (kun answered, nothing is running for this issue). */
  offer: boolean
  /** A run was just started and has not shown up in kun's list yet: say so, offer nothing. */
  pending: boolean
  onStart: () => Promise<void>
  onStop: (n: number) => Promise<void>
  onResume: (n: number) => Promise<void>
}

const pill = "inline-flex min-h-8 items-center rounded-full px-3 text-sm font-medium text-primary transition-colors hover:bg-muted disabled:opacity-50"

/** The long run on this card: a quiet button that asks first, or the run's own state line with Stop or Resume. */
function LongBar({ lang, long }: { lang: Locale; long: LongControl }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [phase, setPhase] = useState<Phase>("idle")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setPhase((p) => nextPhase(p, "start"))
    setError(null)
    try {
      await long.onStart()
      setPhase((p) => nextPhase(p, "ok"))
    } catch (e) {
      setError(errorLine(e) || t(longCopy.failed))
      setPhase((p) => nextPhase(p, "fail"))
    }
  }

  async function change(job: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError(errorLine(e) || t(longCopy.failed))
    } finally {
      setBusy(false)
    }
  }

  const run = long.run
  if (run) {
    const state = runState(run)
    const action = runAction(state)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 lg:col-span-2">
        <p role="status" className="min-w-0 text-sm text-muted-foreground">
          <span dir="ltr">{runRef(run)}</span> · {t(longCopy.runLabel)} · {stateText(state, isAr)} · <span dir="ltr">{progressText(run)}</span>
        </p>
        {action && (
          <button
            type="button"
            className={pill}
            disabled={busy}
            onClick={() => void change(() => (action === "stop" ? long.onStop(run.n) : long.onResume(run.n)))}
          >
            {busy ? t(longCopy.working) : action === "stop" ? t(longCopy.stop) : t(longCopy.resume)}
          </button>
        )}
        {error && <p className="w-full text-sm text-destructive">{error}</p>}
      </div>
    )
  }
  if (long.pending)
    return (
      <p role="status" className="text-sm text-muted-foreground lg:col-span-2">
        {t(longCopy.starting)}
      </p>
    )
  if (!long.offer) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 lg:col-span-2">
      {phase === "idle" || phase === "failed" ? (
        <button type="button" className={pill} onClick={() => setPhase((p) => nextPhase(p, "tap"))}>
          {t(longCopy.goLong)}
        </button>
      ) : phase === "confirm" ? (
        <>
          <p className="min-w-0 text-sm text-muted-foreground">{t(longCopy.confirm)}</p>
          <button type="button" className={pill} onClick={() => void start()}>
            {t(longCopy.start)}
          </button>
          <button type="button" className={cn(pill, "text-muted-foreground")} onClick={() => setPhase((p) => nextPhase(p, "cancel"))}>
            {t(longCopy.cancel)}
          </button>
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {t(longCopy.starting)}
        </p>
      )}
      {error && phase !== "starting" && <p className="w-full text-sm text-destructive">{error}</p>}
    </div>
  )
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-0.5 pt-1">{children}</ul>
    </div>
  )
}

export function IssuePlanCard({
  lang,
  plan,
  issueRef,
  long,
}: {
  lang: Locale
  plan: IssuePlan
  /** `hogwarts#501`: the card names its issue, so it still reads on its own once the banner is acknowledged. */
  issueRef?: string
  /** "Go long" for this issue; absent when there is nothing to offer or show (an older kun, no gh, not in the app). */
  long?: LongControl
}): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  // A plan with nothing to say still shows the card when a long run can be offered or is under way.
  if (plan.empty && !(long && (long.offer || long.pending || long.run))) return null
  const shown = plan.steps.slice(0, MAX_STEPS)
  const more = plan.steps.length - shown.length

  return (
    <section className="grid min-w-0 gap-6 rounded-3xl bg-background p-5 lg:grid-cols-2 lg:gap-x-10">
      {issueRef && (
        <p className="-mb-3 text-sm text-muted-foreground lg:col-span-2">
          <span dir="ltr">{issueRef}</span>
        </p>
      )}
      {plan.steps.length > 0 && (
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t(copy.planSteps)}</p>
          <ol className="flex flex-col gap-2 pt-2">
            {shown.map((s, i) => (
              <li key={`${i}:${s.text}`} className={cn("flex min-w-0 items-start gap-3", s.done && "text-muted-foreground")}>
                <span aria-hidden={s.done !== true} className="mt-1 flex size-4 shrink-0 items-center justify-center">
                  {s.done ? <CheckIcon aria-label={t(copy.stepDone)} className="size-4" /> : <Dot kind="ring" />}
                </span>
                <span dir="auto" className="line-clamp-2 min-w-0 text-start text-base leading-snug">
                  {s.text}
                </span>
              </li>
            ))}
          </ol>
          {more > 0 && (
            <p className="pt-2 text-sm text-muted-foreground">
              <span dir="ltr">+{more}</span> {t(copy.planMore)}
            </p>
          )}
        </div>
      )}
      <div className={cn("flex min-w-0 flex-col gap-4", plan.steps.length === 0 && "lg:col-span-2")}>
        {plan.tools.length > 0 && (
          <Group label={t(copy.planTools)}>
            {plan.tools.map((w) => (
              <li key={w}>
                <span dir="auto" className={word}>
                  {w}
                </span>
              </li>
            ))}
          </Group>
        )}
        {plan.workflow && (
          <Group label={t(copy.planWorkflow)}>
            <li>
              <span dir="auto" className={word}>
                {plan.workflow}
              </span>
            </li>
          </Group>
        )}
        {plan.skills.length > 0 && (
          <Group label={t(copy.planSkills)}>
            {plan.skills.map((w) => (
              <li key={w}>
                <Link href={promptHref(lang, w)} dir="auto" className={link}>
                  {w}
                </Link>
              </li>
            ))}
          </Group>
        )}
        {plan.agents.length > 0 && (
          <Group label={t(copy.planAgents)}>
            {plan.agents.map((w) => (
              <li key={w}>
                <span dir="auto" className={word}>
                  {w}
                </span>
              </li>
            ))}
          </Group>
        )}
        {plan.keywords.length > 0 && (
          <Group label={t(copy.planKeywords)}>
            {plan.keywords.map((w) => (
              <li key={w}>
                <Link href={promptHref(lang, w)} dir="auto" className={link}>
                  {w}
                </Link>
              </li>
            ))}
          </Group>
        )}
        {plan.config.length > 0 && (
          <Group label={t(copy.planConfig)}>
            {plan.config.map((c) => (
              <li key={c.key} className="flex min-w-0 items-baseline gap-1.5">
                <span className="text-sm text-muted-foreground">{t(copy[configLabel[c.key]] as { en: string; ar: string })}</span>
                {c.key === "data" ? (
                  <span className={word}>{t(copy.dataPrivate)}</span>
                ) : (
                  <span dir="ltr" className={word}>
                    {c.key === "due" ? dueShort(c.value, isAr) : c.value}
                  </span>
                )}
              </li>
            ))}
          </Group>
        )}
        {plan.plugins.length > 0 && (
          <Group label={t(copy.planPlugins)}>
            {plan.plugins.map((w) => (
              <li key={w}>
                <span dir="auto" className={word}>
                  {w}
                </span>
              </li>
            ))}
          </Group>
        )}
      </div>
      {long && <LongBar lang={lang} long={long} />}
    </section>
  )
}
