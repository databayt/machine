"use client"

// support — the cases: the open list, the waiting list and one case's detail.
import Link from "next/link"
import { ExternalLink } from "lucide-react"
import type { Locale } from "@/components/local/config"

import { CardGrid, NavCard } from "../shell/cards"
import { openIssue, pullCases } from "./actions"
import { CaseActions } from "./case-actions"
import { copy } from "./config"
import { Card, ErrorLine, Field, Muted, Pill, RowList, useAction, useFlat, word, type T } from "./parts"
import { ago, slaClock, slaOf } from "./view"
import type { Case, SendMeta } from "./types"
import { Door, Reading, Title, Verdict, href } from "./case-parts"
import { DraftGate } from "./draft-gate"
import { Attachments, Trace } from "./trace"

/** Why a case in the waiting queue waits, as a small word (nothing for any other queue). */
const why = (c: Case, t: T): string => (c.queue === "waiting" && c.waitReason ? word(copy.waitReasons, c.waitReason, t) : "")

/** The open cases as cards: the title, and the deadline on the end. Overdue and at-risk cases read in the warning colour. */
export function CaseCards({ cases, lang, view, now, t, empty, column }: { cases: Case[]; lang: Locale; view: string; now: number; t: T; empty: string; column?: boolean }) {
  if (cases.length === 0) return <Muted>{empty}</Muted>
  const isAr = lang === "ar"
  const flat = useFlat()
  if (flat)
    // The settings panel: Sales-style rows. Title, then stage · deadline · sender on the muted line; the state in words.
    return (
      <RowList>
        {cases.map((c) => {
          const sla = slaOf(c, now)
          const line = [word(copy.stages, c.stage, t), c.waitingOn === "human" ? t(copy.waiting) : "", why(c, t), slaClock(sla, isAr), c.senderRole ?? "", c.school].filter(Boolean)
          return (
            <li key={c.id} className="min-w-0">
              <Link href={href(lang, view, c.id)} className="flex min-w-0 items-center gap-2 py-2 no-underline outline-none focus-visible:ring-2 focus-visible:ring-foreground/40">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    <bdi>{c.title || c.id}</bdi>
                  </p>
                  <p className={"truncate text-xs " + (sla.atRisk ? "text-destructive" : "text-muted-foreground")}>
                    {line.join(" · ")}
                    {sla.atRisk && !sla.overdue ? ` · ${t(copy.atRisk)}` : ""}
                  </p>
                </div>
              </Link>
            </li>
          )
        })}
      </RowList>
    )
  return (
    // `column`: one card per row, for a narrow host (the panel in the chat box) where the window-wide
    // breakpoints would still split the list in two and leave each title a few letters.
    <CardGrid className={column ? "sm:grid-cols-1 xl:grid-cols-1" : undefined}>
      {cases.map((c) => {
        const sla = slaOf(c, now)
        return (
          <NavCard
            key={c.id}
            href={href(lang, view, c.id)}
            name={<Title c={c} />}
            hint={
              <>
                <Door c={c} lang={lang} />{" "}
                {[c.school, word(copy.stages, c.stage, t), c.waitingOn === "human" ? t(copy.waiting) : "", why(c, t)].filter(Boolean).join(" · ")}
              </>
            }
            state={<span className={sla.atRisk ? "text-destructive" : undefined}>{slaClock(sla, isAr)}</span>}
          />
        )
      })}
    </CardGrid>
  )
}

/** Pulls the cases from GitHub (so a computer without WhatsApp sees them), then reloads the list. */
export function Refresh({ t, onChange }: { t: T; onChange: () => void }) {
  const act = useAction()
  return (
    <div className="flex flex-col items-start gap-2">
      <Pill
        disabled={act.busy}
        onClick={() =>
          void act.run(async () => {
            await pullCases()
            onChange()
          })
        }
      >
        {act.busy ? t(copy.refreshing) : t(copy.refresh)}
      </Pill>
      <ErrorLine error={act.error} />
    </div>
  )
}

/** "Waiting on me": each case at the human gate, its draft right there. */
export function Waiting({ cases, sends, lang, now, t, onChange }: { cases: Case[]; sends: SendMeta[]; lang: Locale; now: number; t: T; onChange: () => void }) {
  const flat = useFlat()
  if (cases.length === 0) return <Muted>{t(copy.noWaiting)}</Muted>
  return (
    <RowList grid="flex flex-col gap-3">
      {cases.map((c) => {
        const sla = slaOf(c, now)
        return (
          <li key={c.id}>
            <Card>
              <div className="flex items-start justify-between gap-3">
                <span className={flat ? "min-w-0 text-sm" : "min-w-0 font-medium"} dir="auto">
                  {c.title || c.id}
                </span>
                <span className={"shrink-0 tabular-nums " + (flat ? "text-xs " : "text-sm ") + (sla.atRisk ? "text-destructive" : "text-muted-foreground")}>{slaClock(sla, lang === "ar")}</span>
              </div>
              <Door c={c} lang={lang} />
              <DraftGate c={c} sends={sends} lang={lang} now={now} t={t} onChange={onChange} />
            </Card>
          </li>
        )
      })}
    </RowList>
  )
}

/** One case: stage, lane, tier, the deadline's clock, the issue; and the draft gate when it waits on a person. */
export function CaseDetail({ c, sends, lang, now, t, onChange }: { c: Case; sends: SendMeta[]; lang: Locale; now: number; t: T; onChange: () => void }) {
  const isAr = lang === "ar"
  const sla = slaOf(c, now)
  const open = useAction()
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <span className="font-medium" dir="auto">
          {c.title || c.id}
        </span>
        <Door c={c} lang={lang} />
        <Reading c={c} t={t} />
        <Verdict c={c} lang={lang} t={t} />
        <Attachments c={c} t={t} />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <Field label={t(copy.stage)}>{word(copy.stages, c.stage, t)}</Field>
          <Field label={t(copy.lane)}>{word(copy.lanesNames, c.lane, t)}</Field>
          <Field label={t(copy.tier)}>{c.tier ?? "—"}</Field>
          <Field label={t(copy.sla)}>
            <span className={sla.atRisk ? "text-destructive" : undefined}>{slaClock(sla, isAr)}</span>
          </Field>
          <Field label={t(copy.waitingOn)}>{c.waitingOn === "human" ? t(copy.human) : t(copy.agent)}</Field>
          <Field label={t(copy.school)}>{c.school || "—"}</Field>
          <Field label={t(copy.topic)}>{word(copy.topics, c.topic, t)}</Field>
          <Field label={t(copy.opened)}>{ago(c.openedAt, now, isAr)}</Field>
          <Field label={t(copy.updated)}>{ago(c.updatedAt, now, isAr)}</Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {c.url ? (
            <Pill disabled={open.busy} onClick={() => void open.run(() => openIssue(c.url!))}>
              <ExternalLink aria-hidden />
              <span dir="ltr">#{c.issue ?? ""}</span> {t(copy.issue)}
            </Pill>
          ) : (
            <Muted className="text-xs">{t(copy.noIssue)}</Muted>
          )}
        </div>
        <ErrorLine error={open.error} />
      </Card>
      <Trace c={c} t={t} />
      <Card>
        <CaseActions c={c} lang={lang} t={t} onChange={onChange} />
      </Card>
      {c.waitingOn === "human" && c.stage !== "done" && (
        <Card>
          <span className="text-muted-foreground text-sm">{t(copy.draft)}</span>
          <DraftGate c={c} sends={sends} lang={lang} now={now} t={t} onChange={onChange} />
        </Card>
      )}
    </div>
  )
}
