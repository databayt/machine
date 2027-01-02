// orderchain — what the clone's `scripts/loop.mjs` prints, read defensively (the clone can be older or newer than the app),
// the choice behind the selects, and the words for an error. Pure (node --test src/components/orderchain/pure.test.ts).

export type L = { en: string; ar: string }
export type Item = { id: string; title: L }
export type Line = Item & { uses: string[]; asks: { title: L; options: Item[] } | null }
export type Step = Item & { by: string; part: string; model: string | null; effort: string | null }
export type Part = Item & { who: L | null; status: string; note: L | null; why: L | null; fails: L | null }
export type Missing = { line: string | null; title: L | null; text: L }
export type Menu = { lines: Line[]; issues: Item[]; bands: Item[]; heroes: Item[]; levels: Item[]; steps: Step[]; missing: Missing[]; parts: Part[] }

export type Fault = L & { quote: string | null }
export type Block =
  | { kind: "text"; label: L | null; ar: string | null; en: string | null }
  | { kind: "list"; label: L | null; ar: string[]; en: string[] }
  | { kind: "image" | "video" | "pdf"; label: L | null; file: string }
export type Try = { step: string; n: number; at: string; ok: boolean; faults: Fault[]; model: string | null; effort: string | null; broke: string | null }
export type Row = { id: string; line: string; state: string; made: string; issue: string | null; band: string | null; hero: string | null; ask: string | null; step: L }
/** One part of the draft a person may change in place. The clone names the parts; none here means this draft has no words to edit. */
export type Field = { id: string; label: L; lang: "ar" | "en"; text: string }
export type Person = { ask: L; reasons: Item[]; pages: number; fields: Field[] }
export type Run = Row & { at: Step | null; steps: Step[]; blocks: Block[]; faults: Fault[]; misses: number; most: number; tries: Try[]; notes: { title: L; note: L }[]; person: Person | null; level: string | null; given: Given }
/** What the model was given beside the formula: the request in words, the series, the notes with what to do with each, and lessons. */
export type Given = { asked: string | null; series: L | null; notes: { title: L; use: L }[]; lessons: number }

export type Tool = { id: string; name: string; kind: string; does: L | null; state: string; why: L | null; model: string | null }
export type Account = { target: string; ready: boolean; reason: string | null; until: string | null }
export type Tools = { seats: string[]; computer: { id: string; name: string; ready: boolean }[]; items: Tool[]; accounts: Account[] }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null)
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === "string")
/** A pair of words; a plain string or one language stands for both. */
function pair(v: unknown): L | null {
  if (typeof v === "string") return v ? { en: v, ar: v } : null
  const o = obj(v)
  const en = str(o.en) ?? str(o.ar)
  const ar = str(o.ar) ?? en
  return en && ar ? { en, ar } : null
}
const each = <T>(v: unknown, read: (o: Obj) => T | null): T[] => arr(v).flatMap((x) => read(obj(x)) ?? [])

const item = (o: Obj): Item | null => {
  const id = str(o.id)
  return id ? { id, title: pair(o.title) ?? { en: id, ar: id } } : null
}
const step = (o: Obj): Step | null => {
  const i = item(o)
  return i && { ...i, by: str(o.by) ?? "", part: str(o.part) ?? "", model: str(o.model), effort: str(o.effort) }
}
const fault = (o: Obj): Fault | null => {
  const words = pair(o)
  return words && { ...words, quote: str(o.quote) }
}

const field = (o: Obj): Field | null => {
  const [id, label, text] = [str(o.id), pair(o.label), str(o.text)]
  return id && text ? { id, label: label ?? { en: id, ar: id }, lang: o.lang === "en" ? "en" : "ar", text } : null
}
/** Only what the person really changed is sent; an emptied part is not a change, so it can not be sent at all. */
export function changesOf(fields: readonly Field[], now: Readonly<Record<string, string>>): { changed: Record<string, string>; empty: boolean } {
  const moved = fields.flatMap((f) => (now[f.id] !== undefined && now[f.id].trim() !== f.text.trim() ? [[f.id, now[f.id].trim()] as const] : []))
  return { changed: Object.fromEntries(moved), empty: moved.some(([, text]) => !text) }
}

export function parseMenu(raw: unknown): Menu {
  const m = obj(raw)
  return {
    lines: each(m.lines, (o) => {
      const i = item(o)
      const asks = obj(o.asks)
      const title = pair(asks.title)
      return i && { ...i, uses: strs(o.uses), asks: title ? { title, options: each(asks.options, item) } : null }
    }),
    issues: each(m.issues, item),
    bands: each(m.bands, item),
    heroes: each(m.heroes, item),
    levels: each(m.levels, item),
    steps: each(m.steps, step),
    missing: each(m.missing, (o) => {
      const text = pair(o.text)
      return text && { line: str(o.line), title: pair(o.title), text }
    }),
    parts: each(m.parts, (o) => {
      const i = item(o)
      return i && { ...i, who: pair(o.who), status: str(o.status) ?? "", note: pair(o.note), why: pair(o.why), fails: pair(o.fails) }
    }),
  }
}

function row(o: Obj): Row | null {
  const [id, line] = [str(o.id), str(o.line)]
  if (!id || !line) return null
  return { id, line, state: str(o.state) ?? "", made: str(o.made) ?? "", issue: str(o.issue), band: str(o.band), hero: str(o.hero), ask: str(o.ask), step: pair(o.step) ?? { en: "", ar: "" } }
}
export const parseRows = (raw: unknown): Row[] => each(obj(raw).runs, row)

function block(o: Obj): Block | null {
  const label = pair(o.label)
  switch (o.kind) {
    case "text":
      return str(o.ar) || str(o.en) ? { kind: "text", label, ar: str(o.ar), en: str(o.en) } : null
    case "list":
      return { kind: "list", label, ar: strs(o.ar), en: strs(o.en) }
    case "image":
    case "video":
    case "pdf":
      return str(o.file) ? { kind: o.kind, label, file: str(o.file)! } : null
    default:
      return null
  }
}

/** One run; null for `{missing}`, which is what a start answers when something has to be made first. */
export function parseRun(raw: unknown): Run | null {
  const r = obj(raw)
  const base = row(r)
  if (!base) return null
  const p = obj(r.person)
  const g = obj(r.given)
  const ask = pair(p.ask)
  return {
    ...base,
    at: step(obj(r.at)),
    steps: each(r.steps, step),
    blocks: each(r.blocks, block),
    faults: each(r.faults, fault),
    misses: num(r.misses),
    most: num(r.most),
    tries: each(r.tries, (o) => ({ step: str(o.step) ?? "", n: num(o.n), at: str(o.at) ?? "", ok: o.ok === true, faults: each(o.faults, fault), model: str(o.model), effort: str(o.effort), broke: str(o.broke) })),
    notes: each(r.notes, (o) => {
      const [title, note] = [pair(o.title), pair(o.note)]
      return title && note && { title, note }
    }),
    level: str(r.level),
    given: {
      asked: str(g.asked),
      series: pair(g.series),
      lessons: num(g.lessons),
      notes: each(g.notes, (o) => {
        const [title, use] = [pair(o.title), pair(o.use)]
        return title && use && { title, use }
      }),
    },
    person: base.state === "person" && ask ? { ask, reasons: each(p.reasons, item), pages: num(p.pages), fields: each(p.fields, field) } : null,
  }
}

export function parseTools(raw: unknown): Tools {
  const t = obj(raw)
  return {
    seats: strs(t.seats),
    computer: each(t.computer, (o) => (str(o.id) ? { id: str(o.id)!, name: str(o.name) ?? str(o.id)!, ready: o.ready === true } : null)),
    items: each(t.items, (o) => (str(o.id) ? { id: str(o.id)!, name: str(o.name) ?? str(o.id)!, kind: str(o.kind) ?? "", does: pair(o.does), state: str(o.state) ?? "", why: pair(o.why), model: str(o.model) } : null)),
    accounts: each(t.accounts, (o) => (str(o.target) ? { target: str(o.target)!, ready: o.ready === true, reason: str(o.reason), until: str(o.until) } : null)),
  }
}

// ---- the choice ----
export type Choice = { line: string; issue: string | null; band: string | null; hero: string | null; ask: string | null; level: string | null }
/** Before the clone has answered, nothing is known but that it has a first line. */
export const FIRST: Choice = { line: "story", issue: null, band: null, hero: null, ask: null, level: null }

const USUAL = "standard"
/** What was kept from last time. A thing that is not on the lists falls back to the first of each. */
export function choiceIn(kept: unknown, m: Menu): Choice {
  const k = obj(kept)
  const pick = (v: unknown, from: Item[]) => (from.some((x) => x.id === v) ? (v as string) : (from[0]?.id ?? null))
  const line = pick(k.line, m.lines) ?? FIRST.line
  const options = m.lines.find((l) => l.id === line)?.asks?.options ?? []
  return { line, issue: pick(k.issue, m.issues), band: pick(k.band, m.bands), hero: pick(k.hero, m.heroes), ask: options.length ? pick(k.ask, options) : null, level: pick(k.level, m.levels.some((x) => x.id === USUAL) && !m.levels.some((x) => x.id === k.level) ? m.levels.filter((x) => x.id === USUAL) : m.levels) }
}

/** Only what the line uses is sent: an age means nothing to a layout. */
export function wantOf(c: Choice, m: Menu): Choice {
  const line = m.lines.find((l) => l.id === c.line)
  const use = (k: "issue" | "band" | "hero") => (line?.uses.includes(k) ? c[k] : null)
  return { line: c.line, issue: use("issue"), band: use("band"), hero: use("hero"), ask: line?.asks ? c.ask : null, level: c.level }
}

/** The newest run that was made with this very choice. */
export const runFor = (rows: readonly Row[], w: Choice): Row | undefined => rows.find((r) => r.line === w.line && r.issue === w.issue && r.band === w.band && r.hero === w.hero && r.ask === w.ask)

// ---- errors ----
export type Trouble = { code: string; detail: string | null }
const CODES = ["no-access", "no-clone", "old-clone", "not-installed", "no-node", "busy", "bad-input", "mac-only"]
/** An error as a code the screen has words for, or somebody's own sentence (`said`). */
export function troubleOf(e: string): Trouble {
  const text = e.replace(/^Error:\s*/, "").trim()
  if (CODES.includes(text)) return { code: text, detail: null }
  if (text.startsWith("busy:")) return { code: "picture-busy", detail: null }
  if (text.startsWith("limit:")) return { code: "limit", detail: text.slice(6).trim() || null }
  if (text.startsWith("login:")) return { code: "login", detail: null }
  return { code: "said", detail: text }
}

/** The film's still picture beside it: the clone writes both under one name. */
export const stillOf = (film: string): string => film.replace(/\.mp4$/, ".jpg")

/** The hour and minute of an ISO time on this computer's clock, else the text itself. */
export function clock(at: string | null): string {
  const d = at && /^\d{4}-/.test(at) ? new Date(at) : null
  if (!d || Number.isNaN(d.getTime())) return at ?? ""
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** When a limit ends: the hour, with the day when it is not today; words that are not a time stay as they are. */
export function whenOf(at: string, today: Date, lang: "ar" | "en"): string {
  const d = /^\d{4}-/.test(at) ? new Date(at) : null
  if (!d || Number.isNaN(d.getTime())) return at
  const day = d.toDateString() === today.toDateString() ? "" : `${new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en", { weekday: "long", day: "numeric", month: "short" }).format(d)} `
  const hour = lang === "ar" ? clock(at).replace(/\d/g, (n) => "٠١٢٣٤٥٦٧٨٩"[Number(n)]) : clock(at)
  return `${day}${hour}`
}

/** `claude-opus-5-6` as a person says it. */
export const modelName = (id: string): string => {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id)
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id
}
