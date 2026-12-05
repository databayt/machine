// gear — the settings panel and the plus menu of every department, as data. Pure: no React, no IPC
// (node --test src/components/gear/pure.test.ts). The generic part (the tabs and choices `station settings`
// returns, the request `station compose` writes from them) used to live in production/settings-pure.ts, which
// now keeps only what is about films and re-exports these names.

export interface L {
  en: string
  ar: string
}

export interface SettingOption {
  value: string
  label: L
  say: L | null
  hint: L | null
  /** `new`: offered with no film selected; `film`: with one; null: both. */
  when: "new" | "film" | null
}

export interface SettingGroup {
  key: string
  label: L
  q: L | null
  /** The stage that owns the choice (changing it on an open film re-locks that stage). */
  stage: string | null
  default: string | null
  /** The film's locked value (or the default). */
  current: string | null
  options: SettingOption[]
}

export interface SettingTab {
  id: string
  label: L
  /** `ledger`: the tab is drawn from the film ledger (the films, the stages), not from choices. */
  source: string | null
  groups: SettingGroup[]
}

export interface SettingsDoc {
  tabs: SettingTab[]
  sentence: L | null
  /** The tab to show first, when kun names one. */
  open: string | null
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)

/** `{ en, ar }` (either may be missing: the other fills in) or a plain string. */
function lab(v: unknown): L | null {
  if (typeof v === "string") return v.trim() ? { en: v, ar: v } : null
  if (!isObj(v)) return null
  const en = str(v.en)
  const ar = str(v.ar)
  const one = en ?? ar
  return one ? { en: en ?? one, ar: ar ?? one } : null
}

function parseOption(raw: unknown): SettingOption | null {
  if (!isObj(raw)) return null
  const value = str(raw.value)
  if (!value) return null
  return {
    value,
    label: lab(raw.label) ?? { en: value, ar: value },
    say: lab(raw.say),
    hint: lab(raw.hint),
    when: raw.when === "new" || raw.when === "film" ? raw.when : null,
  }
}

function parseGroup(raw: unknown): SettingGroup | null {
  if (!isObj(raw)) return null
  const key = str(raw.key)
  if (!key || !Array.isArray(raw.options)) return null
  const options = raw.options.map(parseOption).filter((o): o is SettingOption => o !== null)
  if (options.length === 0) return null
  return { key, label: lab(raw.label) ?? { en: key, ar: key }, q: lab(raw.q), stage: str(raw.stage), default: str(raw.default), current: str(raw.current) ?? str(raw.default), options }
}

/** The `station settings` JSON. Tolerant: a tab with neither groups nor a source is dropped; null when no tab is left. */
export function parseSettings(raw: unknown): SettingsDoc | null {
  if (!isObj(raw) || raw.error || !Array.isArray(raw.tabs)) return null
  const tabs: SettingTab[] = []
  for (const t of raw.tabs) {
    if (!isObj(t)) continue
    const id = str(t.id)
    if (!id) continue
    const groups = Array.isArray(t.groups) ? t.groups.map(parseGroup).filter((g): g is SettingGroup => g !== null) : []
    const source = str(t.source)
    if (!source && groups.length === 0) continue
    tabs.push({ id, label: lab(t.label) ?? { en: id, ar: id }, source, groups })
  }
  return tabs.length ? { tabs, sentence: lab(raw.sentence), open: str(raw.open) } : null
}

/** What `station compose` made of the choices. `formula` is null when they compose no request. */
export interface Composed {
  formula: string | null
  route: string | null
  record: string | null
  picks: Record<string, string>
  /** Formula slots; may hold the reserved `new: "1"`, which only a fill may carry. */
  set: Record<string, string>
  sentence: L
  keywords: string[]
  tools: string[]
  workflow: string | null
  missing: string[]
}

function strMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (isObj(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "string") out[k] = x
  return out
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

/** The `station compose` JSON; null on an error answer or anything that is not an object. */
export function parseCompose(raw: unknown): Composed | null {
  if (!isObj(raw) || raw.error) return null
  return {
    formula: str(raw.formula),
    route: str(raw.route),
    record: str(raw.record),
    picks: strMap(raw.picks),
    set: strMap(raw.set),
    sentence: lab(raw.sentence) ?? { en: "", ar: "" },
    keywords: strs(raw.keywords),
    tools: strs(raw.tools),
    workflow: str(raw.workflow),
    missing: strs(raw.missing),
  }
}

/** `new` is reserved: it goes to a fill only, never into the slots every later fill inherits. */
export function withoutNew(set: Record<string, string>): Record<string, string> {
  const { new: _n, ...rest } = set
  return rest
}

/** Whether an option is offered: `new` with no film selected, `film` with one, no `when` always. */
export const optionFits = (o: Pick<SettingOption, "when">, hasFilm: boolean): boolean => o.when === null || (hasFilm ? o.when === "film" : o.when === "new")

/** The options of a group the person may pick now. */
export const visibleOptions = (g: SettingGroup, hasFilm: boolean): SettingOption[] => g.options.filter((o) => optionFits(o, hasFilm))

export const groupsOf = (doc: SettingsDoc): SettingGroup[] => doc.tabs.flatMap((t) => t.groups)

/**
 * The choices on screen: the film's current values (or the defaults), over which saved picks lie when they are
 * still offered. A kind that does not fit (an open film has none by default) is left out.
 */
export function initialPicks(doc: SettingsDoc, hasFilm: boolean, saved?: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  const mine = isObj(saved) ? saved : {}
  for (const g of groupsOf(doc)) {
    const fits = visibleOptions(g, hasFilm)
    const ok = (v: unknown): v is string => typeof v === "string" && fits.some((o) => o.value === v)
    const v = ok(mine[g.key]) ? mine[g.key] : ok(g.current) && !(hasFilm && g.key === "kind") ? g.current : ok(g.default) && !hasFilm ? g.default : null
    if (typeof v === "string") out[g.key] = v
  }
  return out
}

// ---- where the choices are kept, which tab opens first -----------------------------------------

/** Where a department's choices are kept on this computer. Video keeps the key it always had (one set per film). */
export const gearPickKey = (dept: string, project: string | null): string =>
  dept === "video" ? `kun.video.settings.${project ?? "_new"}` : `kun.gear.${dept}.${project ?? "_new"}`

/** The tab the panel opens on: the one kun names, else the support desk, else the first. Null with no tabs. */
export function firstTab(doc: SettingsDoc): string | null {
  const named = doc.open ? doc.tabs.find((t) => t.id === doc.open) : undefined
  return (named ?? doc.tabs.find((t) => t.source === "support-panel") ?? doc.tabs[0])?.id ?? null
}

// ---- tab sources ----------------------------------------------------------------------------------

/** A tab drawn from the film ledger: the department keeps the film strip as its whole panel. */
export const LEDGER = "ledger"
/** The sources the generic panel can draw. Any other source ("schools", "calendar", …) hides its tab for now. */
export const GEAR_SOURCES: readonly string[] = [
  "support-panel",
  "crm",
  // Sales: each view (Today, Wave, Funnel, Templates, Pipeline, Funding) is a tab of the gear, not a page of the sidebar.
  "sales-today",
  "sales-wave",
  "sales-funnel",
  "sales-templates",
  "sales-pipeline",
  "sales-funding",
  // Marketing: the social pipeline, one tab per stage.
  "social-calendar",
  "social-draft",
  "social-media",
  "social-publish",
  "social-measure",
]

/** Whether the document draws from the film ledger. */
export const isLedgerDoc = (doc: SettingsDoc): boolean => doc.tabs.some((t) => t.source === LEDGER)

/** The tabs the generic panel can show: choice tabs, and tabs whose source it knows. */
export const shownTabs = (doc: SettingsDoc): SettingTab[] => doc.tabs.filter((t) => t.source === null || GEAR_SOURCES.includes(t.source))

/** The sources whose tab is hidden, once each. */
export const hiddenSources = (doc: SettingsDoc): string[] => [...new Set(doc.tabs.flatMap((t) => (t.source !== null && !GEAR_SOURCES.includes(t.source) ? [t.source] : [])))]

/** The tab that draws a source, among the shown ones. */
export const tabForSource = (doc: SettingsDoc, source: string): SettingTab | null => shownTabs(doc).find((t) => t.source === source) ?? null

/** A CRM record id: `twenty:<type>:<uuid>`. Never a name, a phone number or a message. */
export const CRM_RE = /^twenty:[a-z][a-zA-Z]*:[0-9a-f-]{8,}$/
export const crmRecord = (raw: string): string | null => (CRM_RE.test(raw.trim()) ? raw.trim() : null)

// ---- the plus menu ----------------------------------------------------------------------------------

/** One row of the "+" menu. `attach`: a picker; `action`: a formula that fills the box; `source`: opens a tab of the gear. */
export interface PlusRow {
  kind: "attach" | "action" | "source"
  id: string
  label: L | null
}

/**
 * The `plus` list. It arrives even in an `{ error: "no settings", plus: [...] }` answer, so it is read on its own.
 * Null: kun sent no `plus` key (an older kun), and the composer shows its five rows.
 */
export function parsePlus(raw: unknown): PlusRow[] | null {
  if (!isObj(raw) || !Array.isArray(raw.plus)) return null
  const rows: PlusRow[] = []
  for (const r of raw.plus) {
    if (!isObj(r)) continue
    const id = str(r.id)
    if (!id || (r.kind !== "attach" && r.kind !== "action" && r.kind !== "source")) continue
    rows.push({ kind: r.kind, id, label: lab(r.label) })
  }
  return rows
}

/** What the composer can do with a row. */
export interface PlusHandlers {
  /** The attach ids it has a picker for. */
  attach: readonly string[]
  /** The formula ids of the department (the slash menu's). */
  formulas: readonly string[]
  /** Whether a source row can open the gear. */
  source: boolean
}

/** The rows that have a handler, in kun's order; an unknown attach id, a formula nobody knows or a source with no tab drop out. */
export function usablePlus(rows: PlusRow[], have: PlusHandlers): PlusRow[] {
  return rows.filter((r) => (r.kind === "attach" ? have.attach.includes(r.id) : r.kind === "action" ? have.formulas.includes(r.id) : have.source))
}

// ---- the focus group ----------------------------------------------------------------------------------

/** The sub-department and block the person is focused on: the first group of the gear, above kun's own tabs. */
export interface GearFocus {
  /** The department's title, for "All of …". */
  deptTitle: L
  subs: { name: string; title: L }[]
  sub: string
  onSub: (sub: string) => void
  /** The repo's block names. */
  blocks: string[]
  block: string
  onBlock: (block: string) => void
}

/** Whether there is anything to focus on: a sub-department to pick, or a block. */
export const hasFocus = (f: Pick<GearFocus, "subs" | "blocks"> | null | undefined): f is GearFocus => !!f && (f.subs.length > 0 || f.blocks.length > 0)
