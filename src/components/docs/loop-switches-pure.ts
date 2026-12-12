// docs/loop-switches-pure — the live controls the cards of the Social and Outreach lines carry, with no DOM
// (node --test src/components/docs/loop-switches-pure.test.ts). Each card (by its English text) names control keys; each key is one path
// in kun's loop config: GET/PUT /api/machine/loops/{social|outreach}/config -> { loop, version, updatedAt, updatedBy, config }.
import { validTime } from "../jobs/pure.ts"
import type { Text } from "./config.ts"

export type LoopId = "social" | "outreach"

/** The steps a model can be set for, and the numbers a loop keeps. */
export const MODEL_STEPS = ["rewrite", "digest", "chat", "enrich"] as const
export const NUMBERS = ["stockFloor", "digestEvery", "pauseMinutes", "dailyCap", "quietStart", "quietEnd", "cronTime"] as const
export type ModelStep = (typeof MODEL_STEPS)[number]
export type NumberKey = (typeof NUMBERS)[number]

/** The control keys: `networks` (a switch per channel of each brand), `model:<step>` and `num:<name>`. */
export type ControlKey = "networks" | `model:${ModelStep}` | `num:${NumberKey}`

export interface Network {
  on: boolean
  shareWith?: string
}
export interface LoopConfig {
  brands: Record<string, { networks: Record<string, Network> }>
  models: Record<string, string>
  numbers: Record<string, number | string>
}
export interface LoopDoc {
  loop: LoopId
  version: number
  updatedAt: string
  updatedBy: string
  config: LoopConfig
}

/** What each loop keeps: the models it uses and the numbers it has. Anything else is not a path of its config. */
export const LOOP_SHAPE: Record<LoopId, { models: ModelStep[]; numbers: NumberKey[] }> = {
  social: { models: ["rewrite", "digest"], numbers: ["stockFloor", "digestEvery", "pauseMinutes", "cronTime"] },
  outreach: { models: ["rewrite", "digest", "chat", "enrich"], numbers: ["stockFloor", "digestEvery", "pauseMinutes", "dailyCap", "quietStart", "quietEnd", "cronTime"] },
}

/** The controls of each card, by the card's English text (stations/social-chart.ts, outreach-chart.ts). */
export const LOOP_CONTROLS_OF: Record<string, { loop: LoopId; keys: ControlKey[] }> = {
  // Social
  "The sprint job takes the next social task": { loop: "social", keys: ["num:cronTime"] },
  "Each platform is decided: tweak, share or skip": { loop: "social", keys: ["networks"] },
  "Tweak: a rewrite for this platform": { loop: "social", keys: ["model:rewrite"] },
  "A post can be paused or edited": { loop: "social", keys: ["num:pauseMinutes"] },
  "The stock keeps drafts ahead": { loop: "social", keys: ["num:stockFloor"] },
  "Ten posts are counted": { loop: "social", keys: ["num:digestEvery"] },
  "The digest reads what worked": { loop: "social", keys: ["model:digest"] },
  // Outreach
  "The sprint job takes the next outreach task": { loop: "outreach", keys: ["num:cronTime"] },
  "Evolution carries the message": { loop: "outreach", keys: ["networks"] },
  "The stock is counted": { loop: "outreach", keys: ["num:stockFloor"] },
  "A new lead is enriched": { loop: "outreach", keys: ["model:enrich"] },
  "The cap is one number a day": { loop: "outreach", keys: ["num:dailyCap"] },
  "Quiet hours hold the line still": { loop: "outreach", keys: ["num:quietStart", "num:quietEnd"] },
  "The line can be paused": { loop: "outreach", keys: ["num:pauseMinutes"] },
  "The opener is written": { loop: "outreach", keys: ["model:rewrite"] },
  "The agent answers": { loop: "outreach", keys: ["model:chat"] },
  "Ten sends are counted": { loop: "outreach", keys: ["num:digestEvery"] },
  "The digest reads the replies": { loop: "outreach", keys: ["model:digest"] },
}

export const controlsOf = (card: string): { loop: LoopId; keys: ControlKey[] } | null => LOOP_CONTROLS_OF[card] ?? null

/** The path of a control in the config; `networks` is the whole `brands` branch (a switch for each channel of each brand). */
export function pathOf(key: ControlKey): string[] {
  if (key === "networks") return ["brands"]
  const [kind, name] = key.split(":") as ["model" | "num", string]
  return [kind === "model" ? "models" : "numbers", name]
}

/** Whether this loop's config has this control: its model and number names are the ones `LOOP_SHAPE` lists. */
export function hasControl(loop: LoopId, key: ControlKey): boolean {
  if (key === "networks") return true
  const [kind, name] = key.split(":")
  const shape = LOOP_SHAPE[loop]
  return kind === "model" ? (shape.models as string[]).includes(name) : (shape.numbers as string[]).includes(name)
}

/** An empty config of the loop's own shape, for a test and for the first read that finds nothing. */
export function emptyConfig(loop: LoopId): LoopConfig {
  const shape = LOOP_SHAPE[loop]
  return {
    brands: {},
    models: Object.fromEntries(shape.models.map((m) => [m, ""])),
    numbers: Object.fromEntries(shape.numbers.map((n) => [n, isTime(n) ? "00:00" : 0])),
  }
}

const isTime = (n: string) => n === "quietStart" || n === "quietEnd" || n === "cronTime"

/** The range of each number; times are `HH:MM`. */
export const RANGE: Record<Exclude<NumberKey, "quietStart" | "quietEnd" | "cronTime">, [number, number]> = {
  stockFloor: [0, 500],
  digestEvery: [1, 100],
  pauseMinutes: [1, 1440],
  dailyCap: [0, 500],
}

/** The value a number control may hold, or null: a whole number in its range, or a valid `HH:MM`. */
export function checkNumber(name: NumberKey, raw: string | number): number | string | null {
  if (isTime(name)) return typeof raw === "string" && validTime(raw.trim()) ? raw.trim() : null
  const n = typeof raw === "number" ? raw : /^\d{1,6}$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN
  const [lo, hi] = RANGE[name as keyof typeof RANGE]
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null
}

/** `config` with one control changed (a copy; the input is never touched). `networks` takes a brand and a channel in `at`. */
export function withControl(config: LoopConfig, key: ControlKey, value: boolean | string | number, at?: { brand: string; channel: string }): LoopConfig {
  if (key === "networks") {
    if (!at || typeof value !== "boolean") return config
    const brand = config.brands[at.brand]
    const cur = brand?.networks[at.channel]
    if (!brand || !cur) return config
    return { ...config, brands: { ...config.brands, [at.brand]: { ...brand, networks: { ...brand.networks, [at.channel]: { ...cur, on: value } } } } }
  }
  const [, name] = pathOf(key)
  if (key.startsWith("model:")) return typeof value === "string" ? { ...config, models: { ...config.models, [name]: value } } : config
  const ok = checkNumber(name as NumberKey, value as string | number)
  return ok === null ? config : { ...config, numbers: { ...config.numbers, [name]: ok } }
}

/** The models offered for a step; the current one is always among them. */
export const MODEL_CHOICES = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]
const MODEL_LABELS: Record<string, string> = { "claude-haiku-5-5": "Haiku", "claude-sonnet-5-5": "Sonnet", "claude-opus-5-5": "Opus" }
/** The short name of a model id for the dropdown; an id it does not know shows as written. */
export const modelLabel = (id: string): string => MODEL_LABELS[id] ?? id
export const choicesWith = (current: string | undefined): string[] => (current && !MODEL_CHOICES.includes(current) ? [current, ...MODEL_CHOICES] : MODEL_CHOICES)

/** The answer of a GET or PUT, read: null when it is not a loop document. */
export function readDoc(raw: unknown): LoopDoc | null {
  if (!raw || typeof raw !== "object") return null
  const d = raw as Partial<LoopDoc>
  if ((d.loop !== "social" && d.loop !== "outreach") || typeof d.version !== "number" || !d.config || typeof d.config !== "object") return null
  const c = d.config as Partial<LoopConfig>
  return {
    loop: d.loop,
    version: d.version,
    updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : "",
    updatedBy: typeof d.updatedBy === "string" ? d.updatedBy : "",
    config: { brands: c.brands ?? {}, models: c.models ?? {}, numbers: c.numbers ?? {} },
  }
}

/** What the Rust edge rejects with when kun refuses: `{status, message, body}` (network/loops.rs `LoopError`). */
export interface LoopFailure {
  status: number | null
  message: string
  body: unknown
}
const failureOf = (e: unknown): Partial<LoopFailure> | null => (e && typeof e === "object" ? (e as Partial<LoopFailure>) : null)

/** Kun answers 409 `version_conflict` when the version moved since it was read. */
export const isConflict = (e: unknown): boolean => failureOf(e)?.status === 409 || (typeof e === "string" && /\b409\b/.test(e))
/** 403: the person lacks the loop's department (social is marketing, outreach is sales). */
export const isForbidden = (e: unknown): boolean => failureOf(e)?.status === 403
/** The `current` document a 409 carries, read; null when it has none. */
export const currentOf = (e: unknown): LoopDoc | null => {
  const body = failureOf(e)?.body
  return body && typeof body === "object" ? readDoc((body as { current?: unknown }).current) : null
}

/** The PUT body. */
export const putBody = (baseVersion: number, config: LoopConfig) => ({ baseVersion, config })

/** The brands in the order of the line: hogwarts (balqalam), mkan, kun, databayt; others after, in the order they came. */
export const BRAND_ORDER = ["hogwarts", "balqalam", "mkan", "kun", "databayt"]
export const brandsInOrder = (brands: string[]): string[] => [...brands].sort((a, b) => rank(a) - rank(b))
const rank = (b: string) => (BRAND_ORDER.includes(b) ? BRAND_ORDER.indexOf(b) : BRAND_ORDER.length)

const T = (en: string, ar: string): Text => ({ en, ar })

export const LOOP_COPY = {
  title: T("Live controls of this step", "التحكم المباشر بهذه الخطوة"),
  networks: T("Networks of each brand", "شبكات كل علامة"),
  forbidden: T("You are not in the department of this loop, so you can read it but not change it.", "لست في قسم هذا الخط، فتقرؤه ولا تغيّره."),
  readOnly: T("Read only: kun did not answer, so nothing here can be changed.", "للقراءة فقط: لم يردّ كُن، فلا يمكن تغيير شيء هنا."),
  changed: T("Changed elsewhere. This is the latest, change it again if you still want to.", "تغيّر في مكان آخر. هذه أحدث نسخة، غيّرها مجدداً إن أردت."),
  saved: T("Saved.", "تم الحفظ."),
  badNumber: T("That value is not allowed.", "هذه القيمة غير مسموحة."),
  noBrands: T("No brand is set up on this loop yet.", "لا علامة مضبوطة في هذا الخط بعد."),
  by: T("Last changed by", "آخر تغيير بواسطة"),
  share: T("shares with", "تشارك مع"),
}

export const NAME_OF: Record<string, Text> = {
  "model:rewrite": T("Model that rewrites", "النموذج الذي يعيد الصياغة"),
  "model:digest": T("Model that writes the digest", "النموذج الذي يكتب الملخص"),
  "model:chat": T("Model that answers chats", "النموذج الذي يجيب المحادثات"),
  "model:enrich": T("Model that enriches a lead", "النموذج الذي يثري بيانات العميل"),
  "num:stockFloor": T("Stock floor (drafts or leads kept ahead)", "حد المخزون (مسودات أو عملاء في المقدمة)"),
  "num:digestEvery": T("A digest every this many", "ملخص كل هذا العدد"),
  "num:pauseMinutes": T("A pause lasts (minutes)", "مدة الإيقاف (دقائق)"),
  "num:dailyCap": T("Daily cap of sends", "السقف اليومي للإرسال"),
  "num:quietStart": T("Quiet hours start (Khartoum)", "بداية ساعات الهدوء (الخرطوم)"),
  "num:quietEnd": T("Quiet hours end (Khartoum)", "نهاية ساعات الهدوء (الخرطوم)"),
  "num:cronTime": T("The morning sub-tick runs at", "يعمل الفحص الصباحي في"),
}
