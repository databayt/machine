"use client"

// gear — the settings panel above the chat box, for every department. Kun sends it as data (`station settings`:
// the tabs and the choices, and the "+" menu's `plus` list). Every department has the same first row (sub, block, tabs)
// and the same height; a tab's source is drawn from the registry below: the department's issues and jobs, the support
// desk, the Sales and social views. Video's film strip draws its own tabs in that frame, because it owns the open film.
// A source nobody draws yet hides its tab.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { TabLabel } from "./tab-label"

import { BoxIcon } from "lucide-react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { stationCompose, stationSettings } from "../pack/actions"
import { mkanFeedOfSource } from "../sales/mkan-pure"
import { rowCompose, sourceOf as salesSourceOf, viewOfSource } from "../sales/pure"
import { socialViewOfSource } from "../social/pure"
import { supportViewOfSource } from "../support/pure"
import { copy as chatCopy, tr } from "../chat/config"
import { type EnoughKit, type FillInput, type GearEnough, useEnough } from "./use-enough"
import { MenuSelect, subIcon } from "../chat/department-select"
import {
  type Composed,
  type GearFocus,
  type L,
  type PlusRow,
  type Selection,
  type SettingGroup,
  type SettingsDoc,
  crmRecord,
  gearPickKey,
  hasFocus,
  initialPicks,
  isJobsSource,
  isLedgerDoc,
  countedTabs,
  jobsFor,
  parseCompose,
  parsePlus,
  parseSettings,
  shownTabs,
  tabAmong,
  tabForSource,
  tabsFor,
  visibleOptions,
  withoutNew,
} from "./pure"


// The panels open with the settings, never on the home's first paint: each loads when it is first shown.
const ProductionStrip = dynamic(() => import("../production/content").then((m) => m.ProductionStrip))
const SalesPanel = dynamic(() => import("../sales/panel").then((m) => m.SalesPanel))
const CrmBoard = dynamic(() => import("../sales/crm-board").then((m) => m.CrmBoard))
const MkanView = dynamic(() => import("../sales/mkan-view").then((m) => m.MkanView))
const SalesJobs = dynamic(() => import("../sales/jobs-view").then((m) => m.SalesJobs))
const SocialPanel = dynamic(() => import("../social/panel").then((m) => m.SocialPanel))
const IssuesTab = dynamic(() => import("../tasks/issues-view").then((m) => m.IssuesTab))
const SupportPanel = dynamic(() => import("../support/panel").then((m) => m.SupportPanel))

const copy = {
  focus: { en: "Focus", ar: "التركيز" },
  sub: { en: "Sub-department", ar: "القسم الفرعي" },
  block: { en: "Block", ar: "الكتلة" },
  allOf: { en: "All of {dept}", ar: "كل {dept}" },
  allBlocks: { en: "All", ar: "الكل" },
  crmLabel: { en: "CRM record", ar: "سجل العميل" },
  crmPlaceholder: { en: "twenty:company:…", ar: "twenty:company:…" },
  crmInvalid: {
    en: "Only a CRM record id (twenty:<type>:<id>). Never a name, a phone number or a message.",
    ar: "معرّف سجل العميل فقط (twenty:<النوع>:<المعرّف>). لا اسم ولا رقم هاتف ولا رسالة.",
  },
}

export interface GearOptions {
  dept: string
  repo: string
  lang: Locale
  /** A run is going (the film strip reads again when it ends). */
  busy: boolean
  /** The chat changed the film's ledger: the film strip reads again. */
  refresh: number
  /** The panel is open: the composer's gear toggles it. */
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Video only: a stage card was tapped. */
  onStage: (stage: string) => void
  /** Video only: the selected film. */
  onFilm: (id: string | null) => void
  /** The choices' slots (without the reserved `new`), whenever they change: every later fill carries them. */
  onSettings: (slots: Record<string, string> | null) => void
  /** The sub-department and block selects, shown first in the panel (and alone when the station sends no settings). */
  focus?: GearFocus | null
  /**
   * The composed request has enough and its five seconds passed (see `./enough`): the chat starts it, as the round button
   * would (and does nothing when it is busy or the box has text). Absent: nothing starts by itself, no process runs.
   */
  onAutoStart?: () => void
  /** What a fill of the composed formula takes from the chat: its slots (the chat's `slotsFor`) and its focus. Default: the panel's own slots, no focus. */
  fillInput?: FillInput
  /** Something outside the panel asks it to wait: text in the chat box. The clock holds while it is true and starts its five seconds again after. */
  holdAutoStart?: boolean
}

export interface Gear {
  /** There is a panel: the composer shows the gear. */
  available: boolean
  panel: React.ReactNode
  /** What the choices compose now (null: nothing). */
  composed: Composed | null
  /** The same, as a ref for a send or a Tab that happens later. */
  composedRef: React.RefObject<Composed | null>
  /** The "+" rows kun sent; source rows only when their tab is drawn. Null: kun sent none (an older kun). */
  plus: PlusRow[] | null
  /** Opens the gear on a tab (a generic panel only). */
  openTab: (id: string) => void
  /** Opens the gear on the tab that draws a source. */
  openSource: (source: string) => void
  /** How near the request is to starting by itself (the ring, the level, what the chat will ask). Idle without `onAutoStart`. */
  enough: GearEnough
}

/**
 * The gear of a department: asks `station settings` when the department or repo changes, picks the panel (the film
 * strip for a ledger document, the generic panel otherwise), and keeps what the choices compose.
 */
export function useGear(o: GearOptions): Gear {
  const { dept, repo, lang, busy, refresh, open, onOpenChange, onStage, onFilm, onSettings } = o
  const key = `${dept}|${repo}`
  const [loaded, setLoaded] = useState<{ key: string; raw: unknown } | null>(null)
  // The tab each dept|repo|sub was left on: a sub or block switch brings its own tab back.
  const [tabMemory, setTabMemory] = useState<Record<string, string>>({})
  const [composed, setComposed] = useState<Composed | null>(null)
  const composedRef = useRef<Composed | null>(null)
  // The clock of "enough" hears of every composition the panels make (the hook is below, once sub and block are known).
  const heardRef = useRef<(c: Composed | null) => void>(() => {})
  const onCompose = useCallback((c: Composed | null) => {
    composedRef.current = c
    setComposed(c)
    heardRef.current(c)
  }, [])
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings

  // The settings are read once per department and repo (with every tab and its `when`): a switch of sub or block
  // only filters what is already here, and starts no process.
  useEffect(() => {
    if (!dept) return
    let live = true
    void stationSettings(dept, repo || null, null).then((raw) => live && setLoaded({ key, raw }))
    return () => {
      live = false
    }
  }, [dept, repo, key])

  // Another department: what the last one composed, and its slots, are not this one's.
  useEffect(
    () => () => {
      onCompose(null)
      onSettingsRef.current(null)
    },
    [dept, onCompose],
  )

  const raw = loaded?.key === key ? loaded.raw : undefined
  const doc = useMemo(() => (raw === undefined ? null : parseSettings(raw)), [raw])
  const plusAll = useMemo(() => (raw === undefined ? null : parsePlus(raw)), [raw])
  // Video keeps its strip even for an older kun that has no settings document (the strip has its own fallback).
  const ledger = dept === "video" || (doc !== null && isLedgerDoc(doc))
  const sub = o.focus?.sub ?? ""
  const block = o.focus?.block ?? ""
  const kit = useEnough({ onAutoStart: o.onAutoStart, fillInput: o.fillInput, hold: o.holdAutoStart, dept, repo, sub, block, lang, busy, open, composed })
  heardRef.current = kit.composed
  // Another film is not the request that was being tuned. The strip lists `onFilm` as an effect dependency: keep it stable.
  const resetEnough = kit.enough.reset
  const onFilmReset = useCallback(
    (id: string | null) => {
      resetEnough()
      onFilm(id)
    },
    [resetEnough, onFilm],
  )
  // The tabs the generic panel can draw, then those that fit the sub, the repo and the block.
  const shown = useMemo<SettingsDoc | null>(() => {
    if (!doc || ledger) return null
    const tabs = tabsFor({ tabs: shownTabs(doc), jobs: doc.jobs }, { sub, repo, block })
    return tabs.length ? { ...doc, tabs } : null
  }, [doc, ledger, sub, repo, block])

  const tabKey = `${key}|${sub}`
  const tab = shown ? tabAmong(shown, tabMemory[tabKey]) : null
  const openTab = useCallback(
    (id: string) => {
      setTabMemory((m) => ({ ...m, [tabKey]: id }))
      onOpenChange(true)
    },
    [tabKey, onOpenChange],
  )
  const openSource = useCallback(
    (source: string) => {
      const t = shown ? tabForSource(shown, source) : null
      if (t) openTab(t.id)
    },
    [shown, openTab],
  )
  const plus = plusAll && plusAll.filter((r) => r.kind !== "source" || (shown !== null && tabForSource(shown, r.id) !== null))

  // The sub and block selects lead the first row of the panel; with no tabs to share it with (an older kun, a
  // department with no settings) they are a row of their own.
  const selects = hasFocus(o.focus) ? <FocusSelects focus={o.focus} lang={lang} busy={busy} /> : null
  let panel: React.ReactNode = null
  let alone: React.ReactNode = null
  if (ledger) {
    panel = (
      <ProductionStrip
        selects={selects}
        isAr={lang === "ar"}
        repo={repo}
        busy={busy}
        onStage={onStage}
        onFilm={onFilmReset}
        open={open}
        onOpenChange={onOpenChange}
        onSettings={onSettings}
        onCompose={onCompose}
        onTouch={kit.touch}
        holds={kit.panel}
        refresh={refresh}
      />
    )
  } else if (shown && tab) {
    panel = (
      <GearPanel
        key={key}
        dept={dept}
        repo={repo}
        sel={{ sub, repo, block }}
        lang={lang}
        doc={shown}
        tab={tab}
        onTab={(id) => setTabMemory((m) => ({ ...m, [tabKey]: id }))}
        selects={selects}
        open={open}
        onOpenChange={onOpenChange}
        onCompose={onCompose}
        onSettings={onSettings}
        kit={kit}
      />
    )
  } else if (dept === "support" && !doc) {
    // An older kun has no settings document: the desk stays behind the gear, as it always was.
    alone = <SupportPanel lang={lang} />
  }

  const full: React.ReactNode = panel ?? (selects || alone ? (
    <>
      {selects ? <FocusRow isAr={lang === "ar"}>{selects}</FocusRow> : null}
      {alone}
    </>
  ) : null)

  return { available: full !== null, panel: full, composed, composedRef, plus, openTab, openSource, enough: kit.enough }
}

/** The first row on its own: the selects, flush with the panel's edges, when there are no tabs to share it with. */
function FocusRow({ isAr, children }: { isAr: boolean; children: React.ReactNode }) {
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="mx-1 mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-border/60 pt-2 font-sans text-sm">
      {children}
    </div>
  )
}

/**
 * `▣ Sub ▾  ▣ Block ▾`: where the person's work is aimed, as the start of the first row. Its picks re-rank the home at
 * once. The row has no padding, so the first select is pulled back by its own padding to put its icon on the edge.
 * `display: contents` keeps the group (and its aria-label) out of the row's layout.
 */
function FocusSelects({ focus, lang, busy }: { focus: GearFocus; lang: Locale; busy: boolean }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const l = (x: L) => (isAr ? x.ar : x.en)
  const all = t(copy.allOf).replace("{dept}", l(focus.deptTitle))
  const hasSub = focus.subs.length > 0
  const CurrentSub = subIcon(focus.sub)
  return (
    <div role="group" aria-label={t(copy.focus)} className="contents">
      {hasSub && (
        <MenuSelect
          isAr={isAr}
          label={t(copy.sub)}
          icon={<CurrentSub className="size-4 shrink-0" aria-hidden />}
          allIcon={<CurrentSub className="size-4 shrink-0" aria-hidden />}
          options={focus.subs.map((x) => {
            const Icon = subIcon(x.name)
            return { key: x.name, label: l(x.title), icon: <Icon className="size-4" aria-hidden /> }
          })}
          value={focus.sub || focus.defaultSub}
          onChange={(k) => focus.onSub(k ?? "")}
          allLabel={all}
          noAll={focus.defaultSub !== null}
          disabled={busy}
          className={cn("-ms-2", focus.blocks.length > 0 ? null : "me-3")}
        />
      )}
      {focus.blocks.length > 0 && (
        <MenuSelect
          isAr={isAr}
          label={t(copy.block)}
          icon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
          allIcon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
          options={focus.blocks.map((b) => ({ key: b, label: b, ltr: true, icon: <BoxIcon className="size-4" aria-hidden /> }))}
          value={focus.block || null}
          onChange={(k) => focus.onBlock(k ?? "")}
          allLabel={t(copy.allBlocks)}
          disabled={busy}
          className={cn("me-3", hasSub ? null : "-ms-2")}
        />
      )}
    </div>
  )
}

/** The generic panel: one row (selects, then the tabs), the choice chips and the registry's sources. */
function GearPanel({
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
  // How often each tab's word has played its motion: a hover or a pick plays it again.
  const [plays, setPlays] = useState<Record<string, number>>({})
  const play = (id: string) => setPlays((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }))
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
    if (next) onTab(next.id)
  }
  /** What a tab draws. */
  const body = (x: (typeof doc.tabs)[number]) => {
    const view = viewOfSource(x.source)
    const social = socialViewOfSource(x.source)
    const support = supportViewOfSource(x.source)
    if (support) return <SupportPanel view={support} lang={lang} />
    if (x.source === "dept-issues") return <IssuesTab dept={dept} repo={repo} lang={lang} />
    if (x.source === "crm-board") return <CrmBoard repo={repo} sub={sel.sub} lang={lang} onFormula={startFormula} />
    const mkan = mkanFeedOfSource(x.source)
    if (mkan) return <MkanView feed={mkan} lang={lang} />
    if (isJobsSource(x.source)) return <SalesJobs jobs={jobs} lang={lang} />
    if (view) return <SalesPanel view={view} lang={lang} repo={repo} sub={sel.sub} onFormula={startFormula} onWave={() => openSourceTab(salesSourceOf("wave"))} />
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
          {/* One row, no horizontal padding, on one baseline: sub, block, then the tabs. It stays put; only the content scrolls. */}
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 font-sans text-sm">
            {selects}
            <TabsList className="h-auto w-fit flex-wrap justify-start gap-x-4 gap-y-1 rounded-none bg-transparent p-0">
              {doc.tabs.map((x) => (
                <TabsTrigger
                  key={x.id}
                  value={x.id}
                  // Keep focus in the box: Radix switches on mousedown and skips a prevented event, so switch here.
                  onMouseDown={(e) => {
                    e.preventDefault()
                    onTab(x.id)
                    play(x.id)
                  }}
                  onPointerEnter={() => play(x.id)}
                  className="h-auto flex-none cursor-pointer rounded-none border-0 bg-transparent px-0 py-1 font-sans text-sm font-normal text-muted-foreground/70 shadow-none transition-colors duration-150 hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  <TabLabel text={l(x.label)} isAr={isAr} run={plays[x.id] ?? 0} />
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {doc.tabs.map((x) => (
            // The Queue shows a post and its strip: it gets more room than the other tabs.
            <TabsContent key={x.id} value={x.id} className={cn("m-0 overflow-auto", x.source === "social-queue" || x.source === "social-post" ? "max-h-[min(66vh,32rem)]" : "max-h-[min(38vh,20rem)]")}>
              {/* A tab's code loads on its first open: only its own content waits, never the row. */}
              <Suspense fallback={null}>{body(x)}</Suspense>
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
