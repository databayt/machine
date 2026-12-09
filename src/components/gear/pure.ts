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

/**
 * When a tab shows. A missing list is no condition; `blocks: "any"` means some block is picked (a list: one of them).
 * A tab with no `when` always shows.
 */
export interface TabWhen {
  subs: string[] | null
  repos: string[] | null
  blocks: "any" | string[] | null
}

/** One job of the department's team list: shown for the subs and repos it names (null: all). `confirm` is the yes it asks first. */
export interface SettingsJob {
  key: string
  label: L
  subs: string[] | null
  repos: string[] | null
  confirm: L | null
}

export interface SettingTab {
  id: string
  label: L
  /** `ledger`: the tab is drawn from the film ledger (the films, the stages), not from choices. */
  source: string | null
  groups: SettingGroup[]
  /** Null or absent (the film strip's fallback tabs): the tab always shows. */
  when?: TabWhen | null
}

export interface SettingsDoc {
  tabs: SettingTab[]
  /** Every job of the department; narrow it with [`jobsFor`]. Empty or absent from a kun that sends none. */
  jobs?: SettingsJob[]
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

/** A list of names; null when absent or not a list (no condition). Entries that are not names are dropped. */
function nameList(v: unknown): string[] | null {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : null
}

/** A tab's `when`; null when there is none, or nothing in it conditions anything. */
function parseWhen(raw: unknown): TabWhen | null {
  if (!isObj(raw)) return null
  const subs = nameList(raw.subs)
  const repos = nameList(raw.repos)
  const blocks = raw.blocks === "any" ? "any" : nameList(raw.blocks)
  return subs === null && repos === null && blocks === null ? null : { subs, repos, blocks }
}

function parseJob(raw: unknown): SettingsJob | null {
  if (!isObj(raw)) return null
  const key = str(raw.key)
  if (!key) return null
  return { key, label: lab(raw.label) ?? { en: key, ar: key }, subs: nameList(raw.subs), repos: nameList(raw.repos), confirm: lab(raw.confirm) }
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
    tabs.push({ id, label: lab(t.label) ?? { en: id, ar: id }, source, groups, when: parseWhen(t.when) })
  }
  const jobs = Array.isArray(raw.jobs) ? raw.jobs.map(parseJob).filter((j): j is SettingsJob => j !== null) : []
  return tabs.length ? { tabs, jobs, sentence: lab(raw.sentence), open: str(raw.open) } : null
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

/**
 * The panel's choices as words for the request, when they compose no formula (Marketing's Post tab: brand, channel, type): the
 * request carries them or they are lost. A composed formula already carries its own; no choices, no words.
 */
export function panelChoices(c: Pick<Composed, "formula" | "picks" | "sentence"> | null, isAr: boolean): string {
  const keys = c && !c.formula ? Object.keys(c.picks) : []
  if (!c || keys.length === 0) return ""
  const line = isAr ? c.sentence.ar : c.sentence.en
  return `\n\n## Panel choices\n${line ? `- ${line}\n` : ""}- ${keys.map((k) => `${k}: ${c.picks[k]}`).join(", ")}`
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

// ---- which tabs fit the sub, the repo and the block (no process: kun sent every tab once, with its `when`) --------

/** What is selected now. `sub` "" is "All of the department" (a pack with no default sub); `block` "" is "All". */
export interface Selection {
  sub: string
  repo: string
  block: string
}

/**
 * Whether a tab shows. No `when`, or a missing list, is no condition. A sub of "" (All of the department) narrows
 * nothing; a repo or a block that is not in a given list hides the tab, and `blocks: "any"` wants one picked.
 */
export function tabFits(tab: Pick<SettingTab, "when">, sel: Selection): boolean {
  const w = tab.when
  if (!w) return true
  if (w.subs && sel.sub !== "" && !w.subs.includes(sel.sub)) return false
  if (w.repos && !w.repos.includes(sel.repo)) return false
  if (w.blocks === "any") return sel.block !== ""
  if (w.blocks && !w.blocks.includes(sel.block)) return false
  return true
}

const JOB_SOURCES: readonly string[] = ["team-jobs", "sales-jobs"]
/** Whether a source draws the team's jobs. */
export const isJobsSource = (source: string | null): boolean => source !== null && JOB_SOURCES.includes(source)

/** The tabs on screen, in kun's order. A Jobs tab with no job for the selection is left out: an empty tab says nothing. */
export const tabsFor = (doc: Pick<SettingsDoc, "tabs" | "jobs">, sel: Selection): SettingTab[] =>
  doc.tabs.filter((t) => tabFits(t, sel) && (!isJobsSource(t.source) || jobsFor(doc, sel).length > 0))

/** The jobs on screen: those whose subs and repos (null: any) include the selection. The block never narrows a job. */
export const jobsFor = (doc: Pick<SettingsDoc, "jobs">, sel: Pick<Selection, "sub" | "repo">): SettingsJob[] =>
  (doc.jobs ?? []).filter((j) => (!j.subs || sel.sub === "" || j.subs.includes(sel.sub)) && (!j.repos || j.repos.includes(sel.repo)))

/** The tabs whose choices count in the composed request: every tab with no condition, and a conditional one only while it is open. */
export const countedTabs = (tabs: readonly SettingTab[], open: string | null, sel?: Selection): SettingTab[] =>
  tabs.filter((t) => !t.when || t.id === open || (!t.when.blocks && (!sel || tabFits(t, sel))))

/** The tab to show: the one asked for when it is on screen, else `open` when on screen, else the first (see [`firstTab`]). */
export const tabAmong = (doc: SettingsDoc, wanted: string | null | undefined): string | null =>
  wanted && doc.tabs.some((t) => t.id === wanted) ? wanted : firstTab(doc)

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
  // Support: one tab per view of the desk. `support-panel` is Waiting; older apps know only that id and draw the whole desk.
  "support-panel",
  "support-open",
  "support-knowledge",
  "support-trial",
  "support-jobs",
  // Every department: its open issues, and the jobs its settings list (`sales-jobs` is the id Sales started with).
  "dept-issues",
  "team-jobs",
  "sales-jobs",
  "crm",
  // Sales: the CRM board (one component for Schools, Tenants, Businesses, Board).
  "crm-board",
  // Sales: each view (Today, Wave, Funnel, Templates, Pipeline, Funding) is a tab of the gear, not a page of the sidebar.
  "sales-today",
  "sales-due",
  "sales-wave",
  "sales-funnel",
  "sales-templates",
  "sales-pipeline",
  "sales-funding",
  // Sales > Mkan: the funnel ladder, today's and tomorrow's viewings, the brokers who have not answered (kun's /api/machine/sales/mkan/*).
  "mkan-funnel",
  "mkan-viewings",
  "mkan-brokers",
  // Marketing: the social pipeline, one tab per stage.
  "social-queue",
  "social-post",
  "social-calendar",
  "social-draft",
  "social-media",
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

/** The sub-department and block the person is focused on: the selects at the start of the gear's first row, before kun's tabs. */
export interface GearFocus {
  /** The department's title, for "All of …". */
  deptTitle: L
  subs: { name: string; title: L }[]
  sub: string
  /** The pack's default sub: with one the sub select has no "All of ..." row. Null: it keeps the row. */
  defaultSub: string | null
  onSub: (sub: string) => void
  /** The repo's block names. */
  blocks: string[]
  block: string
  onBlock: (block: string) => void
}

/** Whether there is anything to focus on: a sub-department to pick, or a block. */
export const hasFocus = (f: Pick<GearFocus, "subs" | "blocks"> | null | undefined): f is GearFocus => !!f && (f.subs.length > 0 || f.blocks.length > 0)
