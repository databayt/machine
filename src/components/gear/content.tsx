"use client"

// gear — the settings panel above the chat box, for every department. Kun sends it as data (`station settings`:
// the tabs and the choices, and the "+" menu's `plus` list). Every department has the same first row (sub, block, tabs)
// and the same height; a tab's source is drawn from the registry below: the department's issues and jobs, the support
// desk, the Sales and social views. Video's film strip draws its own tabs in that frame, because it owns the open film.
// A source nobody draws yet hides its tab.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"

import type { Locale } from "@/components/local/config"
import { stationSettingsOrWhy } from "../pack/actions"
import { type FillInput, type GearEnough, useEnough } from "./use-enough"
import { FocusRow, FocusSelects } from "./focus-selects"
import { BundledLine } from "./bundled-line"
import { GearFailed } from "./failed-view"
import { GearPanel, SupportPanel } from "./panel"
import {
  type Composed,
  type GearFocus,
  type PlusRow,
  type SettingsDoc,
  hasFocus,
  isLedgerDoc,
  parsePlus,
  parseSettings,
  shownTabs,
  tabAmong,
  tabForSource,
  tabsFor,
} from "./pure"
import { rowIdOf, rowTabs } from "./within"

// The panel opens with the settings, never on the home's first paint: it loads when it is first shown.
const ProductionStrip = dynamic(() => import("../production/content").then((m) => m.ProductionStrip))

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
  /** Video only: the stage the chat has open, with its film (the Network tab pulses it while a run is busy). */
  stageOpen?: { film: string; stage: string } | null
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
  const [loaded, setLoaded] = useState<{ key: string; raw: unknown; error: string | null } | null>(null)
  // Retry reads the settings again; the reason stays on screen until the answer.
  const [tries, setTries] = useState(0)
  const [reading, setReading] = useState(false)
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
    setReading(true)
    void stationSettingsOrWhy(dept, repo || null, null).then((r) => {
      if (!live) return
      setLoaded({ key, ...r })
      setReading(false)
    })
    return () => {
      live = false
    }
  }, [dept, repo, key, tries])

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
  const tab = shown ? tabAmong({ ...shown, tabs: rowTabs(shown.tabs) }, tabMemory[tabKey]) : null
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
      if (t && shown) openTab(rowIdOf(t.id, shown.tabs))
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
        stageOpen={o.stageOpen}
        onFilm={onFilmReset}
        open={open}
        onOpenChange={onOpenChange}
        onSettings={onSettings}
        onCompose={onCompose}
        onTouch={kit.touch}
        holds={kit.panel}
        refresh={refresh}
        sub={sub}
        block={block}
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

  // The menu did not load: say why, with Retry. Video never gets here (its strip has its own fallback).
  const failed = !panel && loaded?.key === key && loaded.error ? (
    <GearFailed reason={loaded.error} lang={lang} busy={reading} onRetry={() => setTries((n) => n + 1)} />
  ) : null
  // kun did not answer and the app drew its own copy: the panel is whole, with one quiet line and a way to ask kun again.
  const bundledLine = panel && doc?.bundled ? <BundledLine reason={doc.bundledReason ?? ""} lang={lang} busy={reading} onRetry={() => setTries((n) => n + 1)} /> : null
  const full: React.ReactNode = (bundledLine ? <>{panel}{bundledLine}</> : panel) ?? (selects || alone || failed ? (
    <>
      {selects ? <FocusRow isAr={lang === "ar"}>{selects}</FocusRow> : null}
      {failed}
      {alone}
    </>
  ) : null)

  return { available: full !== null, panel: full, composed, composedRef, plus, openTab, openSource, enough: kit.enough }
}
