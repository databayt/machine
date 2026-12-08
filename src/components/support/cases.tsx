"use client"

// support — the cases: the open list, the draft gate (Send / Edit) and one case's detail.
import { useEffect, useState } from "react"
import Link from "next/link"
import { ExternalLink, Image as ImageIcon, Mic, Paperclip, Video } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { Locale } from "@/components/local/config"

import { CardGrid, NavCard } from "../shell/cards"
import { editDraft, openIssue, pullCases, readDraft, readFormula, readReading, requestSend } from "./actions"
import { CaseActions } from "./case-actions"
import { SendRow } from "./send"
import { copy } from "./config"
import { Card, ErrorLine, Field, Muted, Pill, RowList, useAction, useFlat, word, type T } from "./parts"
import { ago, canSendHere, doorLabel, isInAppDoor, mediaSummary, planLine, sendOf, slaClock, slaOf, verdictLabel, type MediaKind } from "./pure"
import type { Case, SendMeta } from "./types"

const href = (lang: Locale, view: string, id: string) => `/${lang}/support/?view=${view}&item=${encodeURIComponent(id)}`

/** One line a case is known by: its title, in the direction its own text reads. */
const Title = ({ c }: { c: Case }) => <span dir="auto">{c.title || c.id}</span>

/** The door a case came through as a small badge, and who sent it as muted text beside it; nothing for an old row. */
const Door = ({ c, lang }: { c: Case; lang: Locale }) => {
  const label = doorLabel(lang === "ar" ? "ar" : "en", c.door)
  if (!label && !c.senderRole) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      {label && <Badge variant="secondary">{label}</Badge>}
      {c.senderRole && (
        <span dir="auto" className="text-muted-foreground text-xs">
          {c.senderRole}
        </span>
      )}
    </span>
  )
}

const MEDIA_ICON: Record<MediaKind, typeof Mic> = { audio: Mic, video: Video, image: ImageIcon, file: Paperclip }

/** What came with a case ("mic 2 · image 1"), what the Mac read from it, or that it is still reading / was held back. */
const Reading = ({ c, t }: { c: Case; t: T }) => {
  const kinds = mediaSummary(c.media)
  const [text, setText] = useState<string | null>(null)
  const readable = kinds.length > 0 && !!c.readAt && !c.readBlocked
  useEffect(() => {
    setText(null)
    if (!readable) return
    let live = true
    void readReading(c.id).then((s) => live && setText(s))
    return () => {
      live = false
    }
  }, [c.id, c.readAt, readable])
  if (kinds.length === 0) return null
  return (
    <>
      <span className="text-muted-foreground inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {kinds.map(({ kind, n }) => {
          const Icon = MEDIA_ICON[kind]
          return (
            <span key={kind} className="inline-flex items-center gap-1">
              <Icon aria-hidden className="size-3.5" />
              <span className="tabular-nums">{n}</span>
            </span>
          )
        })}
      </span>
      {c.readBlocked ? (
        <span className="text-destructive text-xs">{t(copy.readBlocked)}</span>
      ) : !c.readAt ? (
        <Muted className="text-xs">{t(copy.reading)}</Muted>
      ) : text ? (
        <Card>
          <p dir="auto" className="text-muted-foreground max-h-72 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed">
            {text}
          </p>
        </Card>
      ) : null}
    </>
  )
}

/** The classifier's verdict as a chip, its English formula (closed until opened, never fetched when held back), and the plan waiting. */
const Verdict = ({ c, lang, t }: { c: Case; lang: Locale; t: T }) => {
  const label = verdictLabel(lang === "ar" ? "ar" : "en", c.kind)
  const [text, setText] = useState<string | null>(null)
  const readable = !!label && !c.formulaBlocked
  useEffect(() => {
    setText(null)
    if (!readable) return
    let live = true
    void readFormula(c.id).then((s) => live && setText(s))
    return () => {
      live = false
    }
  }, [c.id, c.kind, readable])
  if (!label && !c.planId) return null
  return (
    <>
      {label && (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary">{label}</Badge>
        </span>
      )}
      {c.formulaBlocked ? (
        <span className="text-destructive text-xs">{t(copy.formulaBlocked)}</span>
      ) : text ? (
        <Collapsible>
          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground text-xs transition-colors">{t(copy.formula)}</CollapsibleTrigger>
          <CollapsibleContent>
            <Card>
              <p dir="ltr" className="text-muted-foreground max-h-72 overflow-y-auto whitespace-pre-wrap text-start text-sm leading-relaxed">
                {text}
              </p>
            </Card>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      {c.planId && (
        <Muted className="text-xs">{planLine(lang === "ar" ? "ar" : "en", c.planId)}</Muted>
      )}
    </>
  )
}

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
          const line = [word(copy.stages, c.stage, t), c.waitingOn === "human" ? t(copy.waiting) : "", slaClock(sla, isAr), c.senderRole ?? "", c.school].filter(Boolean)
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
                {[c.school, word(copy.stages, c.stage, t), c.waitingOn === "human" ? t(copy.waiting) : ""].filter(Boolean).join(" · ")}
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

/**
 * The draft's text with Send and Edit. A WhatsApp case at the send stage gets the real Send row (preview, confirm, the Mac sends it when
 * free). A report or chatbot case keeps the old Send: its `send` delivers at once through the hogwarts inbox.
 */
export function DraftGate({ c, sends, lang, now, t, onChange }: { c: Case; sends: SendMeta[]; lang: Locale; now: number; t: T; onChange: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const [readError, setReadError] = useState(false)
  const [printed, setPrinted] = useState<string | null>(null)
  const send = useAction()
  const edit = useAction()

  useEffect(() => {
    setText(null)
    setReadError(false)
    if (!c.draftPath) return
    let live = true
    readDraft(c.draftPath).then(
      (s) => live && setText(s),
      () => live && setReadError(true),
    )
    return () => {
      live = false
    }
  }, [c.draftPath, c.updatedAt])

  return (
    <div className="flex flex-col gap-3">
      {!c.draftPath ? (
        <Muted>{t(copy.noDraft)}</Muted>
      ) : readError ? (
        <Muted>{t(copy.draftFailed)}</Muted>
      ) : text === null ? (
        <Muted>{t(copy.loading)}</Muted>
      ) : (
        <p dir="auto" className="bg-muted/60 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl p-3 text-sm leading-relaxed">
          {text}
        </p>
      )}
      {canSendHere(c) && <SendRow c={c} meta={sendOf(sends, c.id)} now={now} lang={lang} t={t} onChange={onChange} />}
      <div className="flex flex-wrap items-center gap-2">
        {isInAppDoor(c.door) && (
          <Pill
            variant="default"
            disabled={send.busy || c.sendRequested || !c.draftPath}
            onClick={() =>
              void send.run(async () => {
                setPrinted(await requestSend(c.id))
                onChange()
              })
            }
          >
            {c.sendRequested ? t(copy.sendRequested) : t(copy.send)}
          </Pill>
        )}
        {c.draftPath && (
          <Pill disabled={edit.busy} onClick={() => void edit.run(() => editDraft(c.draftPath!))}>
            {t(copy.edit)}
          </Pill>
        )}
      </div>
      {printed !== null && (
        <div className="flex flex-col gap-1">
          <Muted className="text-xs">{t(copy.sendNote)}</Muted>
          <pre dir="ltr" className="bg-muted/60 overflow-x-auto whitespace-pre-wrap break-all rounded-xl p-3 text-xs select-all">
            {printed || "—"}
          </pre>
        </div>
      )}
      <ErrorLine error={send.error ?? edit.error} />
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
