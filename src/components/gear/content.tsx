"use client"

// gear — the settings panel above the chat box, for every department. Kun sends it as data (`station settings`:
// the tabs and the choices, and the "+" menu's `plus` list). Video keeps its film strip as the WHOLE panel (the
// "ledger" entry of the registry below); every other department gets the same tab row and chips, with a tab's
// source drawn from the registry: the support desk, a CRM record field, the Sales views. A source nobody draws yet hides its tab.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { stationCompose, stationSettings } from "../pack/actions"
import { rowCompose, viewOfSource } from "../sales/pure"
import { socialSourceOf, socialViewOfSource } from "../social/pure"
import { copy as chatCopy, tr } from "../chat/config"
import {
  type Composed,
  type L,
  type PlusRow,
  type SettingGroup,
  type SettingsDoc,
  crmRecord,
  firstTab,
  gearPickKey,
  initialPicks,
  isLedgerDoc,
  parseCompose,
  parsePlus,
  parseSettings,
  shownTabs,
  tabForSource,
  visibleOptions,
  withoutNew,
} from "./pure"


// The panels open with the settings, never on the home's first paint: each loads when it is first shown.
const ProductionStrip = dynamic(() => import("../production/content").then((m) => m.ProductionStrip))
const SalesPanel = dynamic(() => import("../sales/panel").then((m) => m.SalesPanel))
const SocialPanel = dynamic(() => import("../social/panel").then((m) => m.SocialPanel))
const SupportPanel = dynamic(() => import("../support/panel").then((m) => m.SupportPanel))

const copy = {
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
}

/**
 * The gear of a department: asks `station settings` when the department or repo changes, picks the panel (the film
 * strip for a ledger document, the generic panel otherwise), and keeps what the choices compose.
 */
export function useGear(o: GearOptions): Gear {
  const { dept, repo, lang, busy, refresh, open, onOpenChange, onStage, onFilm, onSettings } = o
  const key = `${dept}|${repo}`
  const [loaded, setLoaded] = useState<{ key: string; raw: unknown } | null>(null)
  const [tabState, setTabState] = useState<{ key: string; id: string } | null>(null)
  const [composed, setComposed] = useState<Composed | null>(null)
  const composedRef = useRef<Composed | null>(null)
  const onCompose = useCallback((c: Composed | null) => {
    composedRef.current = c
    setComposed(c)
  }, [])
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings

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
  const tabs = doc && !ledger ? shownTabs(doc) : []
  const shown: SettingsDoc | null = doc && tabs.length ? { ...doc, tabs } : null

  const tab = tabState?.key === key && shown?.tabs.some((t) => t.id === tabState.id) ? tabState.id : shown ? firstTab(shown) : null
  const openTab = useCallback(
    (id: string) => {
      setTabState({ key, id })
      onOpenChange(true)
    },
    [key, onOpenChange],
  )
  const openSource = useCallback(
    (source: string) => {
      const t = shown ? tabForSource(shown, source) : null
      if (t) openTab(t.id)
    },
    [shown, openTab],
  )
  const plus = plusAll && plusAll.filter((r) => r.kind !== "source" || (shown !== null && tabForSource(shown, r.id) !== null))

  let panel: React.ReactNode = null
  if (ledger) {
    panel = (
      <ProductionStrip
        isAr={lang === "ar"}
        repo={repo}
        busy={busy}
        onStage={onStage}
        onFilm={onFilm}
        open={open}
        onOpenChange={onOpenChange}
        onSettings={onSettings}
        onCompose={onCompose}
        refresh={refresh}
      />
    )
  } else if (shown && tab) {
    panel = (
      <GearPanel
        key={key}
        dept={dept}
        repo={repo}
        lang={lang}
        doc={shown}
        tab={tab}
        onTab={(id) => setTabState({ key, id })}
        open={open}
        onOpenChange={onOpenChange}
        onCompose={onCompose}
        onSettings={onSettings}
      />
    )
  } else if (dept === "support" && !doc) {
    // An older kun has no settings document: the desk stays behind the gear, as it always was.
    panel = <SupportPanel lang={lang} />
  }

  return { available: panel !== null, panel, composed, composedRef, plus, openTab, openSource }
}

/** The generic panel: the tab row, the choice chips and the registry's sources. */
function GearPanel({
  dept,
  repo,
  lang,
  doc,
  tab,
  onTab,
  open,
  onOpenChange,
  onCompose,
  onSettings,
}: {
  dept: string
  repo: string
  lang: Locale
  doc: SettingsDoc
  tab: string
  onTab: (id: string) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompose: (c: Composed | null) => void
  onSettings: (slots: Record<string, string> | null) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const l = (x: L) => (isAr ? x.ar : x.en)
  const storeKey = gearPickKey(dept, null)
  const [picks, setPicks] = useState<Record<string, string>>(() => initialPicks(doc, false, readSaved(storeKey)))
  /** What the person typed in the CRM field; the pick `record` is set only while it is a record id. */
  const [recordText, setRecordText] = useState("")
  const record = crmRecord(recordText)
  const onComposeRef = useRef(onCompose)
  onComposeRef.current = onCompose
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings

  // Esc closes the panel, as on the film strip.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenChange])

  // Every change of the choices composes the request again; its slots (never `new`) go to every later fill.
  useEffect(() => {
    let live = true
    void (async () => {
      const sent = record ? { ...picks, record } : picks
      const c = Object.keys(sent).length ? parseCompose(await stationCompose(dept, repo || null, null, sent)) : null
      if (!live) return
      // The record id reaches the formula as the `crm` slot.
      const out = c && record ? { ...c, set: { ...c.set, crm: record } } : c
      onComposeRef.current(out)
      onSettingsRef.current(out ? withoutNew(out.set) : null)
    })()
    return () => {
      live = false
    }
  }, [picks, record, dept, repo])

  /** A Sales row asked to start a formula: the request is composed with the school's record as the `crm` slot, and the round button starts it (it sends and closes the panel). */
  const startFormula = useCallback((formula: string, companyId: string, sentence: L) => {
    const c = rowCompose(formula, companyId, sentence)
    if (c) onComposeRef.current(c)
  }, [])
  const choose = (g: SettingGroup, value: string) => {
    const next = { ...picks, [g.key]: value }
    setPicks(next)
    writeSaved(storeKey, next)
  }
  const current = doc.tabs.find((x) => x.id === tab)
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
        onChange={(e) => setRecordText(e.target.value)}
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

  return (
    // The film strip is English only and pinned left to right; this panel's labels come in both languages, so it follows the app's.
    <div dir={isAr ? "rtl" : "ltr"} className="relative leading-5">
      <div
        role="region"
        aria-label={t(chatCopy.settings)}
        className={cn(
          "mx-1 mt-2 overflow-y-auto border-t border-border/60 px-2 pb-1 pt-3",
          // The desk sizes itself; a Sales view (rows, numbers, the pipeline) gets more room than a row of chips.
          current?.source === "support-panel" ? null : viewOfSource(current?.source ?? null) || socialViewOfSource(current?.source ?? null) ? "max-h-[min(70vh,36rem)] overflow-x-auto" : "max-h-[min(50vh,24rem)]",
        )}
      >
        {/* Radix tabs default to left-to-right on their own: hand them the panel's direction. */}
        <Tabs value={tab} onValueChange={onTab} dir={isAr ? "rtl" : "ltr"} className="gap-3">
          <TabsList className="h-auto w-fit flex-wrap justify-start gap-x-4 gap-y-1 rounded-none bg-transparent p-0">
            {doc.tabs.map((x) => (
              <TabsTrigger
                key={x.id}
                value={x.id}
                // Keep focus in the box: Radix switches on mousedown and skips a prevented event, so switch here.
                onMouseDown={(e) => {
                  e.preventDefault()
                  onTab(x.id)
                }}
                className="h-auto flex-none cursor-pointer rounded-none border-0 bg-transparent px-0 py-1 font-sans text-sm font-normal text-muted-foreground/70 shadow-none transition-colors duration-150 hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none"
              >
                {l(x.label)}
              </TabsTrigger>
            ))}
          </TabsList>

          {doc.tabs.map((x) => (
            <TabsContent key={x.id} value={x.id} className="m-0">
              {x.source === "support-panel" ? (
                <SupportPanel lang={lang} />
              ) : viewOfSource(x.source) ? (
                <SalesPanel view={viewOfSource(x.source)!} lang={lang} onFormula={startFormula} />
              ) : socialViewOfSource(x.source) ? (
                <SocialPanel
                  view={socialViewOfSource(x.source)!}
                  lang={lang}
                  // A tab hands its work to the next one: the tab that draws that view opens.
                  onView={(v) => {
                    const next = tabForSource(doc, socialSourceOf(v))
                    if (next) onTab(next.id)
                  }}
                />
              ) : (
                <div className="space-y-2.5 font-sans">
                  {x.groups.length > 0 ? chips(x) : null}
                  {x.source === "crm" ? recordField : null}
                </div>
              )}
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
