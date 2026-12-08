"use client"

// support — what a person does with one case: diagnose it with the agent, record who closed it, mark the quality, save the answer as knowledge.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Locale } from "@/components/local/config"

import { handOffClick } from "../chat/handoff"
import { promptHref } from "../menu/config"
import { closeCase, draftKnowledge, guideSlugs, markCase } from "./actions"
import { copy } from "./config"
import { ApplyRow } from "./send"
import { Muted, Pill, useAction, type T } from "./parts"
import { canClose, cleanSlug, deriveKeywords, diagnosePrompt, isClosed, type Closer, type Outcome } from "./pure"
import type { Case, GuideSlug } from "./types"

/** The loop's answer as one quiet line: recorded (and whether it reached the issue) or refused (and why). */
function Note({ o, t, done }: { o: Outcome | null; t: T; done: string }) {
  if (!o) return null
  const text = o.ok ? `${done}${o.posted ? ` · ${t(copy.postedToIssue)}` : ` · ${t(copy.localOnly)}`}` : `${t(copy.refused)}${o.detail ? `: ${o.detail}` : ""}`
  return (
    <p dir="auto" className={"text-xs " + (o.ok ? "text-muted-foreground" : "text-destructive")}>
      {text}
    </p>
  )
}

const label = (c: Closer): keyof Pick<typeof copy, "closedByMe" | "closedWithAgent" | "needsAbdout"> =>
  c === "ali" ? "closedByMe" : c === "ali+agent" ? "closedWithAgent" : "needsAbdout"

/** Close buttons ask once before they record: a close in the trial posts to the issue. */
function CloseRow({ c, t, onChange }: { c: Case; t: T; onChange: () => void }) {
  const [asking, setAsking] = useState<Closer | null>(null)
  const [out, setOut] = useState<Outcome | null>(null)
  const act = useAction()
  const pick = (by: Closer) => (
    <Pill key={by} disabled={act.busy} onClick={() => setAsking(by)}>
      {t(copy[label(by)])}
    </Pill>
  )
  return (
    <div className="flex flex-col gap-2">
      {asking ? (
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm">
            {t(copy.closeAsk)} {t(copy.closers[asking])}
          </span>
          <Pill
            variant="default"
            disabled={act.busy}
            onClick={() =>
              void act.run(async () => {
                setOut(await closeCase(c.id, asking))
                setAsking(null)
                onChange()
              })
            }
          >
            {t(copy.confirmClose)}
          </Pill>
          <Pill variant="ghost" disabled={act.busy} onClick={() => setAsking(null)}>
            {t(copy.cancel)}
          </Pill>
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">{(["ali", "ali+agent", "abdout"] as const).map(pick)}</div>
      )}
      <Note o={out} t={t} done={t(copy.recorded)} />
      {act.error && (
        <p dir="auto" className="text-destructive line-clamp-3 text-xs">
          {act.error}
        </p>
      )}
    </div>
  )
}

/** Abdout's mark on a closed case; anyone can click it, by convention it is his. */
function MarkRow({ c, t, onChange }: { c: Case; t: T; onChange: () => void }) {
  const [out, setOut] = useState<Outcome | null>(null)
  const act = useAction()
  const mark = (m: "up" | "down") =>
    void act.run(async () => {
      setOut(await markCase(c.id, m))
      onChange()
    })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-sm">{t(copy.markQuality)}</span>
        <Button type="button" size="icon-sm" variant={c.quality === "up" ? "default" : "outline"} className="rounded-full" aria-label={t(copy.good)} aria-pressed={c.quality === "up"} disabled={act.busy} onClick={() => mark("up")}>
          <ThumbsUpIcon aria-hidden />
        </Button>
        <Button type="button" size="icon-sm" variant={c.quality === "down" ? "default" : "outline"} className="rounded-full" aria-label={t(copy.poor)} aria-pressed={c.quality === "down"} disabled={act.busy} onClick={() => mark("down")}>
          <ThumbsDownIcon aria-hidden />
        </Button>
      </div>
      <Note o={out} t={t} done={t(copy.recorded)} />
      {act.error && (
        <p dir="auto" className="text-destructive line-clamp-3 text-xs">
          {act.error}
        </p>
      )}
    </div>
  )
}

const area = "border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 min-h-20 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"

/** The small knowledge form: the loop scrubs it into a draft under ~/.cache/support; nothing reaches the database from here. */
function KnowledgeForm({ c, t }: { c: Case; t: T }) {
  const [open, setOpen] = useState(false)
  const [guides, setGuides] = useState<GuideSlug[]>([])
  const [symptom, setSymptom] = useState(c.title)
  const [keywords, setKeywords] = useState("")
  const [ar, setAr] = useState("")
  const [en, setEn] = useState("")
  const [slug, setSlug] = useState("")
  const [out, setOut] = useState<Outcome | null>(null)
  const [missing, setMissing] = useState(false)
  const act = useAction()

  useEffect(() => {
    if (!open) return
    let live = true
    void guideSlugs().then((g) => live && setGuides(g))
    return () => {
      live = false
    }
  }, [open])

  if (!open)
    return (
      <div>
        <Pill onClick={() => setOpen(true)}>{t(copy.saveKnowledge)}</Pill>
      </div>
    )

  const submit = () => {
    const guideSlug = cleanSlug(slug)
    if (!symptom.trim() || !ar.trim() || !en.trim() || !guideSlug) {
      setMissing(true)
      return
    }
    setMissing(false)
    const typed = keywords.split(/[,،]/).map((k) => k.trim()).filter(Boolean)
    void act.run(async () => setOut(await draftKnowledge(c.id, { symptom, keywords: typed.length ? typed : deriveKeywords(symptom), answerAr: ar, answerEn: en, guideSlug })))
  }

  const field = (name: string, children: React.ReactNode) => (
    <label className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{name}</span>
      {children}
    </label>
  )
  return (
    <div className="flex flex-col gap-3">
      {field(t(copy.symptom), <Input dir="auto" value={symptom} maxLength={200} placeholder={t(copy.symptomHint)} onChange={(e) => setSymptom(e.target.value)} />)}
      {field(t(copy.answerAr), <textarea dir="rtl" lang="ar" className={area} value={ar} maxLength={500} onChange={(e) => setAr(e.target.value)} />)}
      {field(t(copy.answerEn), <textarea dir="ltr" lang="en" className={area} value={en} maxLength={500} onChange={(e) => setEn(e.target.value)} />)}
      {field(
        t(copy.guide),
        <>
          <Input dir="ltr" list={`guides-${c.id}`} value={slug} placeholder={t(copy.guideHint)} onChange={(e) => setSlug(e.target.value)} />
          <datalist id={`guides-${c.id}`}>
            {guides.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.titleEn || g.titleAr}
              </option>
            ))}
          </datalist>
        </>,
      )}
      {field(t(copy.keywords), <Input dir="auto" value={keywords} onChange={(e) => setKeywords(e.target.value)} />)}
      <div className="flex flex-wrap items-center gap-2">
        <Pill variant="default" disabled={act.busy} onClick={submit}>
          {act.busy ? t(copy.saving) : t(copy.saveDraft)}
        </Pill>
        <Pill variant="ghost" disabled={act.busy} onClick={() => setOpen(false)}>
          {t(copy.cancel)}
        </Pill>
      </div>
      {missing && <Muted className="text-destructive text-xs">{t(copy.needFields)}</Muted>}
      <Note o={out} t={t} done={t(copy.draftSaved)} />
      {act.error && (
        <p dir="auto" className="text-destructive line-clamp-3 text-xs">
          {act.error}
        </p>
      )}
    </div>
  )
}

/** One case's actions, bare: Diagnose always; the close row while it is open; the mark once it is closed; the knowledge form. */
export function CaseActions({ c, lang, t, onChange }: { c: Case; lang: Locale; t: T; onChange: () => void }) {
  const router = useRouter()
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button asChild size="sm" variant="outline" className="rounded-full">
          <Link href={promptHref(lang, diagnosePrompt(c))} onClick={handOffClick(router, lang, diagnosePrompt(c))}>{t(copy.diagnose)}</Link>
        </Button>
      </div>
      {!isClosed(c) && <ApplyRow c={c} lang={lang} t={t} onChange={onChange} />}
      {isClosed(c) && c.closedBy && (
        <Muted className="text-xs">
          {t(copy.closedBy)}: {t(copy.closers[c.closedBy as Closer] ?? { en: c.closedBy, ar: c.closedBy })}
        </Muted>
      )}
      {canClose(c) && <CloseRow c={c} t={t} onChange={onChange} />}
      {isClosed(c) && <MarkRow c={c} t={t} onChange={onChange} />}
      <KnowledgeForm c={c} t={t} />
    </div>
  )
}
