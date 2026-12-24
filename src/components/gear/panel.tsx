"use client"

// gear/panel — the generic panel of the gear: one row (selects, then the tabs), the choice chips and the registry's sources.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"

import { Tabs, TabsContent } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { homesViewOfSource } from "../homes/pure"
import { stationCompose } from "../pack/actions"
import { mkanFeedOfSource } from "../sales/mkan-pure"
import { rowCompose, sourceOf as salesSourceOf, viewOfSource } from "../sales/pure"
import { warmSocial } from "../social/gear-bridge"
import { socialViewOfSource } from "../social/pure"
import { supportViewOfSource } from "../support/pure"
import { copy as chatCopy, tr } from "../chat/config"
import { Fold } from "./fold"
import { TabRow } from "./tab-row"
import type { EnoughKit } from "./use-enough"
import { useSocialPicks } from "./use-social-picks"
import { partsOf, rowIdOf, rowTabs } from "./within"
import {
  type Composed,
  type L,
  type Selection,
  type SettingGroup,
  type SettingsDoc,
  crmRecord,
  gearPickKey,
  initialPicks,
  isJobsSource,
  countedTabs,
  jobsFor,
  parseCompose,
  tabForSource,
  visibleOptions,
  withoutNew,
} from "./pure"

// The panels open with the settings, never on the home's first paint: each loads when it is first shown.
const HomesPanel = dynamic(() => import("../homes/content").then((m) => m.HomesPanel))
const SalesPanel = dynamic(() => import("../sales/panel").then((m) => m.SalesPanel))
const CrmBoard = dynamic(() => import("../sales/crm-board").then((m) => m.CrmBoard))
const MkanView = dynamic(() => import("../sales/mkan-view").then((m) => m.MkanView))
const SalesJobs = dynamic(() => import("../sales/jobs-view").then((m) => m.SalesJobs))
const SalesJobSlides = dynamic(() => import("../sales/jobs-slides").then((m) => m.SalesJobSlides))
const SocialPanel = dynamic(() => import("../social/panel").then((m) => m.SocialPanel))
const TextbookPanel = dynamic(() => import("../textbook/content").then((m) => m.TextbookPanel))
const LoopPanel = dynamic(() => import("../orderchain/content").then((m) => m.LoopPanel))
const ToolsPanel = dynamic(() => import("../orderchain/tools").then((m) => m.ToolsPanel))
const IssuesTab = dynamic(() => import("../tasks/issues-view").then((m) => m.IssuesTab))
export const SupportPanel = dynamic(() => import("../support/panel").then((m) => m.SupportPanel))

/** A Queue shows a post or a school with its film, Sending holds the switches and Loop a whole draft: they get more room than the other tabs. */
const TALL = ["social-queue", "social-post", "sales-wave", "sales-out", "repo-loop"]

const copy = {
  crmLabel: { en: "CRM record", ar: "سجل العميل" },
  crmPlaceholder: { en: "twenty:company:…", ar: "twenty:company:…" },
  crmInvalid: {
    en: "Only a CRM record id (twenty:<type>:<id>). Never a name, a phone number or a message.",
    ar: "معرّف سجل العميل فقط (twenty:<النوع>:<المعرّف>). لا اسم ولا رقم هاتف ولا رسالة.",
  },
}

/** The generic panel: one row (selects, then the tabs), the choice chips and the registry's sources. */
export function GearPanel({
  dept,
  repo,
  sel,
  lang,
  doc,
  tab,
  onTab,
  selects,
  open,
  onOpenChange,
  onCompose,
  onSettings,
  kit,
}: {
  dept: string
  repo: string
  sel: Selection
  lang: Locale
  /** The tabs on screen (already narrowed by sub, repo and block) and the department's whole job list. */
  doc: SettingsDoc
  tab: string
  onTab: (id: string) => void
  selects: React.ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompose: (c: Composed | null) => void
  onSettings: (slots: Record<string, string> | null) => void
  /** The clock of "enough": the person's own touches go to it, and the panel tells it when something holds it. */
  kit: EnoughKit
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const l = (x: L) => (isAr ? x.ar : x.en)
  const row = rowTabs(doc.tabs)
  const storeKey = gearPickKey(dept, null)
  // What the person chose, over every tab ever shown; what counts is only the choices of the tabs on screen.
  const [saved, setSaved] = useState<Record<string, string>>(() => readSaved(storeKey))
  // A tab conditioned on the block (Sales' Pitch) counts only while it is the open one; one conditioned on the sub or repo counts whenever it fits.
  const picks = useMemo(() => initialPicks({ ...doc, tabs: countedTabs(doc.tabs, tab, { sub: sel.sub, repo: sel.repo, block: sel.block }) }, false, saved), [doc, saved, tab, sel.sub, sel.repo, sel.block])
  const picksKey = JSON.stringify(picks)
  /** What the person typed in the CRM field; the pick `record` is set only while it is a record id. */
  const [recordText, setRecordText] = useState("")
  const hasCrmField = doc.tabs.some((x) => x.source === "crm")
  const record = hasCrmField ? crmRecord(recordText) : null
  const onComposeRef = useRef(onCompose)
  onComposeRef.current = onCompose
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings

  useSocialPicks({ doc, repo, saved, save: (next) => (setSaved(next), writeSaved(storeKey, next)), onTab })

  // Esc closes the panel, as on the film strip; while the ring runs, the first Esc only stops it (until the next touch).
  const ringing = kit.ringing
  const stop = kit.enough.stop
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (ringing) stop()
      else onOpenChange(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenChange, ringing, stop])

  // Every change of the visible choices composes the request again; its slots (never `new`) go to every later fill.
  // The key is the choices themselves, so a sub or block switch that leaves them as they were starts nothing; with
  // no visible group (and no CRM record) nothing is composed.
  useEffect(() => {
    let live = true
    void (async () => {
      const shownPicks = JSON.parse(picksKey) as Record<string, string>
      const sent = record ? { ...shownPicks, record } : shownPicks
      const c = Object.keys(sent).length ? parseCompose(await stationCompose(dept, repo || null, null, sent, sel.sub || null)) : null
      if (!live) return
      // The record id reaches the formula as the `crm` slot.
      const out = c && record ? { ...c, set: { ...c.set, crm: record } } : c
      onComposeRef.current(out)
      onSettingsRef.current(out ? withoutNew(out.set) : null)
    })()
    return () => {
      live = false
    }
    // With no choices on screen a row's own request (Quote on one school) is all there is: another sub drops it.
  }, [picksKey, record, dept, repo, sel.sub])

  /** A Sales row asked to start a formula: the request is composed with the school's record as the `crm` slot, and the round button starts it (it sends and closes the panel). */
  const startFormula = useCallback((formula: string, companyId: string, sentence: L) => {
    const c = rowCompose(formula, companyId, sentence)
    if (c) onComposeRef.current(c)
  }, [])
  /** A Support row asked to start a formula (take, fix, save an answer): its ref rides in the sentence; support formulas have no record slot. */
  const startSupport = useCallback((formula: string, sentence: L) => {
    onComposeRef.current({ formula, route: null, record: null, picks: {}, set: {}, sentence, keywords: [], tools: [], workflow: null, missing: [] })
  }, [])
  const choose = (g: SettingGroup, value: string) => {
    kit.touch(g.key, picks[g.key] !== value)
    const next = { ...saved, [g.key]: value }
    setSaved(next)
    writeSaved(storeKey, next)
  }
  /** The choice chips of a tab, one row per group. */
  const chips = (x: (typeof doc.tabs)[number]) => (
    <>
      {x.groups.map((g) => (
        <div key={g.key} className="flex items-center gap-3">
          <span className="w-20 shrink-0 text-xs text-muted-foreground">{l(g.label)}</span>
          <div className="flex flex-wrap gap-1.5">
            {visibleOptions(g, false).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={picks[g.key] === opt.value}
                title={opt.hint ? l(opt.hint) : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(g, opt.value)}
                className={cn(
                  "rounded-full px-3 py-1 text-sm transition-colors duration-150",
                  picks[g.key] === opt.value ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {l(opt.label)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  )
  /** The school's CRM record id: it reaches the formula as the `crm` slot. */
  const recordField = (
    <div className="space-y-1.5 font-sans">
      <input
        value={recordText}
        onChange={(e) => {
          kit.touch("record", crmRecord(e.target.value) !== record)
          setRecordText(e.target.value)
        }}
        placeholder={t(copy.crmPlaceholder)}
        aria-label={t(copy.crmLabel)}
        aria-invalid={recordText.trim() !== "" && !record}
        dir="ltr"
        spellCheck={false}
        autoComplete="off"
        className="w-full rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus:border-foreground/40"
      />
      {recordText.trim() !== "" && !record && <p className="text-xs text-muted-foreground">{t(copy.crmInvalid)}</p>}
    </div>
  )
  const jobs = jobsFor(doc, sel).map((j) => ({ key: j.key, label: j.label, confirm: j.confirm }))
  /** The tab that draws a source, when this sub and repo show one. */
  const openSourceTab = (source: string) => {
    const next = tabForSource(doc, source)
    if (next) onTab(rowIdOf(next.id, doc.tabs))
  }
  /** What a tab draws. */
  const body = (x: (typeof doc.tabs)[number]) => {
    const view = viewOfSource(x.source)
    const social = socialViewOfSource(x.source)
    const support = supportViewOfSource(x.source)
    const homes = homesViewOfSource(x.source)
    if (homes) return <HomesPanel view={homes} lang={lang} />
    if (support) return <SupportPanel view={support} lang={lang} onFormula={startSupport} />
    if (x.source === "repo-loop") return <LoopPanel lang={lang} />
    if (x.source === "repo-tools") return <ToolsPanel lang={lang} />
    if (x.source === "dept-issues") return <IssuesTab dept={dept} repo={repo} sub={sel.sub} lang={lang} />
    if (x.source === "textbook-books" || x.source === "textbook-waiting") return <TextbookPanel view={x.source === "textbook-books" ? "books" : "waiting"} lang={lang} />
    if (x.source === "crm-board") return <CrmBoard repo={repo} sub={sel.sub} lang={lang} onFormula={startFormula} />
    const mkan = mkanFeedOfSource(x.source)
    if (mkan) return <MkanView feed={mkan} lang={lang} />
    if (isJobsSource(x.source)) return x.source === "sales-jobs" ? <SalesJobSlides jobs={jobs} lang={lang} /> : <SalesJobs jobs={jobs} lang={lang} />
    if (view) return <SalesPanel view={view} lang={lang} repo={repo} sub={sel.sub} onFormula={startFormula} onWave={() => openSourceTab(salesSourceOf("wave"))} jobs={jobs} />
    // The Post tab's brand, platform and type are this panel's own choices: the groups, what is picked, and how a pick is made.
    if (social) return <SocialPanel view={social} lang={lang} picks={{ groups: x.groups, picks, choose }} />
    return (
      <div className="space-y-2.5 font-sans">
        {x.groups.length > 0 ? chips(x) : null}
        {x.source === "crm" ? recordField : null}
      </div>
    )
  }

  return (
    // The film strip is English only and pinned left to right; this panel's labels come in both languages, so it follows the app's.
    <div dir={isAr ? "rtl" : "ltr"} className="relative leading-5" {...kit.panel}>
      <div role="region" aria-label={t(chatCopy.settings)} className="mx-1 mt-2 border-t border-border/60 pb-1 pt-2">
        {/* Radix tabs default to left-to-right on their own: hand them the panel's direction. */}
        <Tabs value={tab} onValueChange={onTab} dir={isAr ? "rtl" : "ltr"} className="gap-3">
          <TabRow tabs={row} tab={tab} onTab={onTab} onHover={(x) => socialViewOfSource(x.source) && warmSocial()} selects={selects} isAr={isAr} />

          {row.map((x) => (
            <TabsContent key={x.id} value={x.id} className={cn("m-0 overflow-auto ps-1.75", x.source && TALL.includes(x.source) ? "max-h-[min(66vh,32rem)]" : "max-h-[min(38vh,20rem)]")}>
              {/* A tab's code loads on its first open: only its own content waits, never the row. */}
              <Suspense fallback={null}>{body(x)}</Suspense>
              {partsOf(x.id, doc.tabs).map((p) => (
                <Fold key={p.id} label={l(p.label)} className="border-foreground/10 mt-3 border-t pt-2">
                  <Suspense fallback={null}>{body(p)}</Suspense>
                </Fold>
              ))}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  )
}

function readSaved(key: string): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeSaved(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}
