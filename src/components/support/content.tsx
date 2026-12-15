"use client"

// support — the Support place. `/support/` is the home (flat cards); `?view=` swaps in one view (open, waiting, knowledge, lanes,
// jobs) and `&item=<caseId>` one case. Bare: no title, toolbar or links; the sidebar is the breadcrumb. Read in the
// client (static export).
import { useSearchParams } from "next/navigation"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import Link from "next/link"
import { useState } from "react"
import { ClockIcon, InboxIcon, LightbulbIcon, XIcon, type LucideIcon } from "lucide-react"

import { OpenInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { CaseCards, CaseDetail, Refresh, Waiting } from "./cases"
import { copy } from "./config"
import { Knowledge } from "./kb"
import SupportLoading, { SupportSkeleton } from "./loading"
import { Jobs, Lanes } from "./lanes"
import { AutoSwitch, Queue, WeekRollup } from "./queue"
import { openFullDiskAccess } from "./actions"
import { ErrorLine, Muted, Pill, useAction, type T } from "./parts"
import { Trial } from "./trial"
import type { Groups } from "./types"
import { caseById, counts, helpViewOf, noticeText, openCases, viewOf, waitingCases } from "./view"
import { helpTitles } from "./config-help"
import { BoardPage } from "./board-page"
import { SupportPanel } from "./panel"
import { useSupport } from "./use-support"

export default function Support({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const isAr = lang === "ar"
  const params = useSearchParams()
  const view = viewOf(params.get("view"))
  const item = params.get("item")
  const { inApp, state, failed, now, reload } = useSupport()
  const again = () => void reload()

  if (inApp === null) return <SupportLoading />
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  // The channels, knowledge and reports views read files and GitHub, not the loop's state: they draw without waiting for it.
  const help = helpViewOf(params.get("view"))
  if (help === "reports" || help === "accepted" || help === "fixing")
    return (
      <PageShell title={t(helpTitles[help])} className="max-w-6xl">
        <BoardPage lang={lang} />
      </PageShell>
    )
  if (help)
    return (
      <PageShell title={t(helpTitles[help])} className="max-w-6xl">
        <SupportPanel view={help} lang={lang} />
      </PageShell>
    )
  if (!state)
    return (
      <PageShell title={t(copy.title)} className={view && view !== "waiting" && !item ? "max-w-6xl" : undefined}>
        {failed ? <Muted>{t(copy.failed)}</Muted> : <SupportSkeleton home={!view && !item} />}
      </PageShell>
    )

  const cases = state.cases.cases

  if (item) {
    const c = caseById(cases, item)
    return (
      <PageShell title={c?.title ?? t(copy.title)}>
        {c ? <CaseDetail c={c} sends={state.sends} lang={lang} now={now} t={t} onChange={again} /> : <Muted>{t(copy.notFound)}</Muted>}
      </PageShell>
    )
  }

  if (view === "open")
    return (
      <PageShell title={t(copy.open)} className="max-w-6xl">
        <CaseCards cases={openCases(cases)} lang={lang} view="open" now={now} t={t} empty={t(copy.noCases)} />
        <Refresh t={t} onChange={again} />
      </PageShell>
    )
  if (view === "waiting")
    return (
      <PageShell title={t(copy.waiting)}>
        <Waiting cases={waitingCases(cases)} sends={state.sends} lang={lang} now={now} t={t} onChange={again} />
      </PageShell>
    )
  if (view === "knowledge")
    return (
      <PageShell title={t(copy.knowledge)} className="max-w-6xl">
        <Knowledge entries={state.kb.entries} t={t} onChange={again} />
      </PageShell>
    )
  if (view === "lanes")
    return (
      <PageShell title={t(copy.lanes)} className="max-w-6xl">
        <Lanes bench={state.bench} t={t} onChange={again} />
      </PageShell>
    )
  if (view === "jobs")
    return (
      <PageShell title={t(copy.jobs)} className="max-w-6xl">
        <Jobs runs={state.runs} groups={state.groups} now={now} isAr={isAr} t={t} onChange={again} />
      </PageShell>
    )

  if (view === "trial")
    return (
      <PageShell title={t(copy.trial)} className="max-w-6xl">
        <Trial marking={state.toMark} lang={lang} now={now} t={t} onChange={again} />
      </PageShell>
    )

  const n = counts(state, now)
  const base = `/${lang}/support/?view=`
  return (
    <PageShell title={t(copy.title)} className="max-w-6xl">
      <ReadingNotice groups={state.groups} lang={lang} now={now} t={t} />
      <AutoSwitch t={t} />
      <Queue cases={cases} lang={lang} now={now} t={t} />
      <WeekRollup t={t} reload={state.cases.cases.length} />
      <HomeOptions
        options={[
          { key: "waiting", href: base + "waiting", label: t(copy.waiting), state: String(n.waiting), Icon: InboxIcon },
          { key: "open", href: base + "open", label: t(copy.open), state: n.atRisk > 0 ? `${n.open} · ${n.atRisk} ${t(copy.atRisk)}` : String(n.open), Icon: ClockIcon },
          { key: "knowledge", href: base + "knowledge", label: t(copy.knowledge), state: String(n.kb), Icon: LightbulbIcon },
        ]}
        clear={t(copy.clear)}
      />
    </PageShell>
  )
}

/** One quiet line, only when reading the school groups needs a person (no access, stale or failing); a healthy read shows nothing. */
function ReadingNotice({ groups, lang, now, t }: { groups: Groups; lang: Locale; now: number; t: T }) {
  const act = useAction()
  const notice = groups.notice
  if (!notice) return null
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <Muted>{noticeText(notice, groups.lastReadAt, lang, now)}</Muted>
        {notice === "no-access" && (
          <Pill disabled={act.busy} onClick={() => void act.run(openFullDiskAccess)}>
            {t(copy.groupsOpenSettings)}
          </Pill>
        )}
      </div>
      <ErrorLine error={act.error} />
    </div>
  )
}

interface Option {
  key: string
  href: string
  label: string
  state: string
  Icon: LucideIcon
}

/** The home: a flat list of exactly three (icon, label, count); hovering a row shows a ✕ that clears it for this visit. Lanes and Run now are children of Support in the sidebar. */
function HomeOptions({ options, clear }: { options: Option[]; clear: string }) {
  const [cleared, setCleared] = useState<string[]>([])
  return (
    <ul className="flex w-full flex-col">
      {options
        .filter((o) => !cleared.includes(o.key))
        .map(({ key, href, label, state, Icon }) => (
          <li key={key} className="group flex items-center justify-between gap-2">
            <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 no-underline outline-none focus-visible:ring-2 focus-visible:ring-foreground/40">
              <Icon aria-hidden className="text-muted-foreground size-5 shrink-0" />
              <span className="truncate">{label}</span>
              <span dir="ltr" className="text-muted-foreground ms-auto shrink-0 text-sm tabular-nums">
                {state}
              </span>
            </Link>
            <button
              type="button"
              aria-label={clear}
              onClick={() => setCleared((c) => [...c, key])}
              className="text-muted-foreground hover:text-foreground size-6 shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
            >
              <XIcon aria-hidden className="size-4" />
            </button>
          </li>
        ))}
    </ul>
  )
}
