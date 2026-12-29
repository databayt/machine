// production — the settings panel as data: the tabs and choices `station settings` returns, the request
// `station compose` writes from them, and the choices hard-coded today as the fallback for an older kun.
// Pure: no React, no IPC (node --test src/components/production/settings.test.ts).
// The generic part (types, parsers, option rules) now lives in gear/pure.ts and is re-exported here, so every
// import of these names keeps working.
import { copy } from "./config.ts"
import {
  type Composed,
  type L,
  type SettingGroup,
  type SettingsDoc,
  type Selection,
  type SettingTab,
  groupsOf,
  jobsFor,
  tabsFor,
} from "../gear/pure.ts"
export type { Composed, L, SettingGroup, SettingOption, SettingTab, SettingsDoc } from "../gear/pure.ts"
export type { Selection } from "../gear/pure.ts"
export { jobsFor, tabsFor } from "../gear/pure.ts"
export { initialPicks, optionFits, parseCompose, parseSettings, visibleOptions, withoutNew } from "../gear/pure.ts"
import { SETTING_CHOICES, type VideoSettings, defaultSettings, mergeSettings, settingsSlots } from "./video-settings.ts"

/**
 * The tab sources the film strip draws. A tab with any other source is hidden: it used to draw the Films list. Keep
 * the opt-in ones in step with `VIDEO_SOURCES` in pack/station_film.rs (the list this build asks kun for).
 */
export const STRIP_SOURCES: readonly string[] = ["ledger", "network", "video-queue", "video-tools", "team-jobs"]

/** The tabs on screen: those whose source the strip draws, then those kun shows for this sub and repo (and a Jobs tab only with a job). */
export function videoTabs(doc: Pick<SettingsDoc, "tabs" | "jobs">, sel: Selection): SettingTab[] {
  return tabsFor({ tabs: doc.tabs.filter((t) => t.source === null || STRIP_SOURCES.includes(t.source)), jobs: doc.jobs }, sel)
}

/** The tab the strip opens on when kun names one (`open`) and it is on screen; null otherwise. */
export const openTab = (doc: Pick<SettingsDoc, "open">, tabs: readonly SettingTab[]): string | null =>
  doc.open && tabs.some((t) => t.id === doc.open) ? doc.open : null

/**
 * Where choices are kept on this computer: an open film has its own key, a NEW film one per repo, so one brand's format
 * never opens another's. The old `_new` key, shared by every repo, is no longer read.
 */
export const pickKey = (film: string | null, repo: string): string => `kun.video.settings.${film ?? `_new:${repo || "all"}`}`

// ---- the fallback: the choices hard-coded today (an older kun has no `station settings`) ----------

const FALLBACK_TABS: { id: "format" | "style"; keys: (keyof VideoSettings)[] }[] = [
  { id: "format", keys: ["ratio", "length", "resolution", "fps", "platform"] },
  { id: "style", keys: ["look", "voice", "captions", "music", "version"] },
]

/** A chip's text: lengths and voices read as words, the rest as they are. */
function fallbackLabel(k: keyof VideoSettings, v: string): L {
  const w = (c: L): L => c
  if (k === "length" && v === "source") return w(copy.matchSource)
  if (k === "fps") return { en: `${v} fps`, ar: `${v} fps` }
  if (k === "voice") return w(v === "source" ? copy.voiceSource : v === "stock" ? copy.voiceStock : copy.none)
  if ((k === "music" || k === "captions") && (v === "none" || v === "off")) return w(copy.off)
  return { en: v, ar: v }
}

const STAGE_OF: Record<keyof VideoSettings, string> = { ratio: "request", length: "request", platform: "request", version: "request", resolution: "render", fps: "render", look: "visual", voice: "audio", music: "audio", captions: "edit" }

export const FALLBACK_SETTINGS: SettingsDoc = {
  tabs: [
    { id: "film", label: copy.film, source: "ledger", groups: [] },
    ...FALLBACK_TABS.map((t) => ({
      id: t.id,
      label: copy[t.id],
      source: null,
      groups: t.keys.map((k): SettingGroup => {
        const d = defaultSettings()[k]
        return {
          key: k,
          label: copy[k],
          q: null,
          stage: STAGE_OF[k],
          default: d,
          current: d,
          options: SETTING_CHOICES[k].map((v) => ({ value: v, label: fallbackLabel(k, v), say: null, hint: null, when: null })),
        }
      }),
    })),
    { id: "stages", label: copy.stages, source: "ledger", groups: [] },
  ],
  sentence: null,
  open: null,
}

/**
 * The request the fallback composes: only for a NEW film (`video.production.plan`); an open film composes none. The slots
 * are today's `settingsSlots`, and the sentence is the picked labels.
 */
export function composeLocal(doc: SettingsDoc, picks: Record<string, string>, film: string | null = null): Composed {
  const s = mergeSettings(defaultSettings(), picks)
  const set = settingsSlots(s)
  const label = (k: keyof VideoSettings): string => {
    const g = groupsOf(doc).find((x) => x.key === k)
    return g?.options.find((o) => o.value === s[k])?.label.en ?? s[k]
  }
  const sentence = [`${label("platform")} ${label("ratio")}`, label("length"), label("look"), label("voice")].join(" · ")
  return {
    formula: film ? null : "video.production.plan",
    route: null,
    record: film ? null : "film",
    picks: { ...s },
    set,
    sentence: { en: sentence, ar: sentence },
    keywords: [],
    tools: [],
    workflow: null,
    missing: [],
  }
}
