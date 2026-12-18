// docs/net-live — the chat network lit by something real: a sentence the gate has read in its preview mode (preview.ts), or a run the
// ledger kept (gate/recent.rs). No React. (node --test src/components/docs/net-live.test.ts)
import { parseCommand } from "../chat/command-parse.ts"
import { opensWithSlash } from "../chat/permission-pure.ts"
import { routeBySeat } from "../chat/seat-route-pure.ts"
import { AGENTS, KUN, mentionTarget, type TargetRow } from "../chat/target-pure.ts"
import { severalJobs } from "../front/several.ts"
import type { RecentRun } from "../gate/types.ts"
import type { Text } from "./config.ts"
import { Road, walk, type Agent, type Case, type Lit, type Walk } from "./net-pure.ts"
import { EFFORT } from "./net-run.ts"
import type { Preview } from "./preview.ts"
import { NODES } from "./stations/net-layers.ts"
import { DEPTS } from "./stations/net-scene.ts"

const same = (s: string): Text => ({ en: s, ar: s })

// ---- a sentence ----------------------------------------------------------------------------------------------------------------------

/** The agents and the two sites the words can name, as the chat's own rules take them. */
const ROWS: TargetRow[] = [
  ...AGENTS.map((a) => ({ target: `agent:${a.driver}`, name: a.name, group: "agent" as const })),
  { target: "seat:chatgpt", name: "ChatGPT", group: "seat" },
  { target: "seat:perplexity", name: "Perplexity", group: "seat" },
]

/** Who the words ask for, by the chat's own two rules; null leaves the pick as it is. */
function named(text: string): Agent | null {
  const to = mentionTarget(text, ROWS) ?? routeBySeat(text, KUN, ROWS)
  if (!to) return null
  if (to.startsWith("seat:")) return "seat"
  const driver = to.slice("agent:".length)
  return driver === "claude" ? "kun" : (driver as Agent)
}

/** The case of a typed sentence: what the gate read, over the picks that are not the words' to decide. */
export function caseOf(p: Preview, base: Case): Case {
  const text = p.typed.trim()
  const c: Case = { ...base, door: "type", first: true, uses: [], lane: null, laneRead: false, words: "open" }
  if (parseCommand(text, new Set())) return { ...c, door: "command" }
  if (opensWithSlash(text)) return { ...c, words: "skill" }
  const u = p.understood
  const agent = base.agent === "kun" ? (named(text) ?? "kun") : base.agent
  if (!u) return { ...c, agent }
  const words = u.formula ? "placed" : u.loose ? "loose" : severalJobs(text) ? "several" : "open"
  return { ...c, agent, words, dept: DEPTS.some((d) => d.id === u.dept) ? u.dept : c.dept, sub: u.sub ?? c.sub, repo: u.repo ?? c.repo, lane: u.lane }
}

/** The walk of a sentence with the gate's real numbers on it: what lost stands by, faint, with its score. */
export function walkSentence(p: Preview, base: Case): Walk {
  const c = caseOf(p, base)
  const w = walk(c)
  const u = p.understood
  if (!u || c.door === "command" || c.words === "skill") return w
  const lit = [...w.lit]
  const score = (layer: string, scores: Record<string, number>): void => {
    const top = Math.max(1, ...Object.values(scores))
    for (const [id, n] of Object.entries(scores)) {
      if (n <= 0 || !NODES.has(`${layer}:${id}`)) continue
      const at = lit.findIndex((l) => l.id === `${layer}:${id}`)
      if (at >= 0) lit[at] = { ...lit[at]!, value: same(String(n)) }
      else lit.push({ id: `${layer}:${id}`, weight: Math.min(0.45, 0.1 + (0.35 * n) / top), value: same(String(n)), why: { en: "Your words touch it, but not clearly enough.", ar: "تمسّه كلماتك، لكن ليس بوضوح كافٍ." } })
    }
  }
  score("gate", u.deptScores)
  score("lane", u.laneScores)
  return { ...w, lit }
}

/** Whether the words leave the lane to the reader: said beside the map, and no lane is lit as chosen. */
export const unsure = (p: Preview, base: Case): boolean => {
  const c = caseOf(p, base)
  return !!p.understood && !p.understood.lane && c.door === "type" && c.words !== "skill"
}

// ---- a run that was kept ---------------------------------------------------------------------------------------------------------------

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === "string" ? v : "")
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** A tool's name as the tool it belongs to; null for one the map has no place for. */
export function toolOf(name: string): string | null {
  const n = name.toLowerCase()
  if (/github/.test(n)) return "github"
  if (/seat|\(web\)/.test(n)) return "seats"
  if (/^web(search|fetch)|^mcp__(ref|context7|scrapling)/.test(n)) return "web"
  if (/browser|chrome|playwright/.test(n)) return "browser"
  if (/neon|prisma|postgres|database/.test(n)) return "database"
  if (/twenty|crm/.test(n)) return "crm"
  if (/blender|filmcraft|higgs|figma|image/.test(n)) return "media"
  if (/cloudflare|vercel|deploy/.test(n)) return "deploy"
  if (/memory|knowledge|search_kb|read_doc|^mcp__kun__/.test(n)) return "knowledge"
  return /^(bash|shell|read|write|edit|multiedit|glob|grep|notebookedit|ls)$/.test(n) ? "code" : null
}

const DRIVER: Record<string, string> = { claude: "who:claude", codex: "who:codex", opencode: "who:opencode", agy: "who:agy", hermes: "who:hermes", web: "who:seat", free: "who:free" }
/** A rung of the ladder by the name the note gives it (model/ladder.rs rung_name). */
const RUNG: Record<string, string> = { claude: "who:claude", codex: "who:codex", agy: "who:agy", antigravity: "who:agy", opencode: "who:opencode", hermes: "who:hermes", omniroute: "who:free", nvidia: "who:free", openrouter: "who:free" }

/** The model a trace names, as a node: one of Claude's families, else its own. */
const modelOf = (m: string): string => (["opus", "sonnet", "haiku"].find((f) => m.toLowerCase().includes(f)) ? `model:${["opus", "sonnet", "haiku"].find((f) => m.toLowerCase().includes(f))}` : "model:own")

/** A layer the run passed that nothing was written down about, and the walk itself. */
export interface Kept extends Walk {
  /** Layers with no record: shown as "not recorded", never guessed. */
  unknown: string[]
}

/** What one kept run says about its road. Only what was written down is lit. */
export function walkRun(run: RecentRun): Kept {
  const r = new Road()
  const t = obj(run.trace)
  const [gate, front, route] = [obj(t.gate), obj(t.front), obj(t.route)]
  const voice = run.source === "voice"
  r.add(voice ? "door:hold" : "door:type", voice ? "You spoke it." : "You typed it.", voice ? "قلتها بصوتك." : "كتبتها.")
  if (voice) r.add("write:whisper", "Your voice became text here.", "صار صوتك نصاً هنا.")
  const used = DEPTS.find((d) => d.id === str(gate.usedDept))
  if (used) r.add("scene:dept", "The run was in this department.", "كان العمل في هذا القسم.", { value: used.title })
  if (str(gate.repo)) r.add("scene:repo", "The run was in this repo.", "كان العمل في هذا المستودع.", { value: same(str(gate.repo)) })
  if (str(gate.sub)) r.add("scene:sub", "The words pointed at this part.", "أشارت الكلمات إلى هذا الجزء.", { value: used?.subs.find((s) => s.id === str(gate.sub))?.title ?? same(str(gate.sub)) })
  if (t.gate) {
    const fixes = list(gate.fixes).length
    r.add("gate:words", fixes ? "The dictionary fixed words." : "Nothing needed fixing.", fixes ? "صحح القاموس كلمات." : "لم يلزم أي تصحيح.", fixes ? { value: same(String(fixes)) } : {})
    const scores = obj(gate.scores)
    const top = Math.max(1, ...Object.values(scores).map(Number))
    for (const d of DEPTS) {
      const n = Number(scores[d.id] ?? 0)
      const mine = d.id === used?.id
      if (mine) r.add(`gate:${d.id}`, "The department it ran in.", "القسم الذي عمل فيه.", n > 0 ? { value: same(String(n)) } : {})
      else if (n > 0) r.add(`gate:${d.id}`, "Your words touched it.", "لمسته كلماتك.", { value: same(String(n)), weight: Math.min(0.45, 0.1 + (0.35 * n) / top) })
    }
    if (str(gate.formula)) r.add("gate:formula", "The words matched a ready request.", "طابقت الكلمات طلباً جاهزاً.")
  }
  if (str(front.source)) {
    const ok = !!str(front.kind)
    r.add(str(front.source) === "local" ? "reader:local" : "reader:haiku", ok ? "It read the message." : "It was asked and did not answer.", ok ? "قرأ الرسالة." : "سُئل ولم يجب.", { weight: ok ? 1 : 0.3 })
    if (front.kind === "split") r.add("reader:split", "It split the work into steps.", "قسّم العمل إلى خطوات.")
  }
  if (run.refined) r.add("reader:brief", "A brief was written from your words.", "كُتب موجز من كلماتك.")
  if (run.intent && NODES.has(`lane:${run.intent}`)) r.add(`lane:${run.intent}`, "The lane it took.", "المسار الذي سلكه.")
  else if (front.kind === "answer") r.add("lane:chat", "The reader answered it.", "رد عليه القارئ.")
  if (t.route) {
    const id = str(route.route)
    if (NODES.has(`route:${id}`)) r.add(`route:${id}`, "The route it ran on.", "الطريقة التي عمل بها.")
    const model = str(route.model)
    const effort = str(route.effort)
    if (model) r.add(modelOf(model), "The model it was given.", "النموذج الذي أُعطي له.", { value: effort in EFFORT ? EFFORT[effort as keyof typeof EFFORT] : modelOf(model) === "model:own" ? same(model) : undefined })
    const who = DRIVER[str(route.driver)]
    if (who) r.add(who, "It ran here.", "عمل هنا.")
  }
  for (const f of list(t.fallbacks).map(obj)) {
    const to = RUNG[str(f.to).toLowerCase()]
    if (!to) continue
    r.add(to, "The work moved here.", "انتقل العمل إلى هنا.", { weight: 0.6 })
    if (to === "who:free") r.add("pay:free", "It moved to a free route.", "انتقل إلى مسار مجاني.")
  }
  for (const x of list(t.tools).map(obj)) {
    const tool = toolOf(str(x.name))
    if (tool) r.add(`tool:${tool}`, "It was used.", "استُخدمت.")
  }
  if (run.outcome === "ok" && front.kind !== "split") r.add(str(route.route) === "plan" ? "end:plan" : "end:answer", "It finished.", "اكتمل.")
  else if (run.outcome === "ok") r.add("end:issue", "The steps were offered as issues.", "عُرضت الخطوات كقضايا.")
  else r.stop("It stopped before it finished.", "توقف قبل أن يكتمل.")
  r.add("end:ledger", "This is the line it left.", "هذا هو السطر الذي تركه.")
  const order = [...NODES.keys()]
  const lit = r.lit.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  return { lit, stopped: r.stopped, unknown: unrecorded(lit, !!t.route) }
}

/** The layers a run always has something to say about, when it said nothing. An answer at the gate has no route to record. */
const unrecorded = (lit: Lit[], ran: boolean): string[] => (ran ? ["gate", "lane", "pay", "route", "model"] : ["gate"]).filter((layer) => !lit.some((l) => l.id.startsWith(`${layer}:`)))
