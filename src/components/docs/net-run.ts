// docs/net-run — the second half of a walk (net-pure.ts): who pays, the route, the model, who runs it, the tools and the ending.
import type { Agent, Case, Effort, Model, Road, Route } from "./net-pure.ts"
import { actionOf } from "./net-offers.ts"
import { isPrivate } from "./net-pure.ts"
import { LANES } from "./stations/lanes-table.ts"

interface Run {
  route: Route
  model: Model
  effort: Effort
}
/** What each lane runs with: kun's table (departments/_shared/intents.json) with its engine lane's model and effort (engine.json). */
export const LANE_RUN: Record<string, Run> = {
  ask: { route: "quick", model: "sonnet", effort: "low" },
  explain: { route: "quick", model: "sonnet", effort: "medium" },
  brainstorm: { route: "plan", model: "opus", effort: "high" },
  plan: { route: "plan", model: "opus", effort: "high" },
  build: { route: "plan", model: "opus", effort: "medium" },
  fix: { route: "do", model: "opus", effort: "medium" },
  check: { route: "plan", model: "opus", effort: "medium" },
  research: { route: "quick", model: "sonnet", effort: "low" },
  write: { route: "do", model: "sonnet", effort: "medium" },
  make: { route: "do", model: "opus", effort: "medium" },
  account: { route: "do", model: "opus", effort: "medium" },
  operate: { route: "do", model: "opus", effort: "medium" },
}
/** What a route runs with by itself, in every department's pack. */
export const ROUTE_RUN: Record<Route, Run> = {
  plan: { route: "plan", model: "opus", effort: "high" },
  do: { route: "do", model: "opus", effort: "medium" },
  quick: { route: "quick", model: "sonnet", effort: "low" },
  workflow: { route: "workflow", model: "opus", effort: "high" },
}
export const EFFORT = { low: { en: "low", ar: "منخفض" }, medium: { en: "medium", ar: "متوسط" }, high: { en: "high", ar: "عالٍ" } } as const
const OTHERS: Agent[] = ["codex", "agy", "opencode", "hermes"]

const laneOf = (r: Road): string | null => r.lit.find((l) => l.id.startsWith("lane:"))?.id.slice(5) ?? null

/** The route, the model and the effort a run gets: your pick, then the pin in Settings, then the lane (yours, else kun's), then the route's own. */
export function runOf(c: Case, lane: string | null): Run {
  const l = lane ? LANE_RUN[lane] : undefined
  const route = c.route ?? (actionOf(c)?.route as Route | undefined) ?? (c.words === "placed" ? undefined : l?.route) ?? "plan"
  const base = l ?? ROUTE_RUN[route]
  const own = lane ? c.saved?.lanes[lane] : undefined
  return { route, model: c.model ?? c.saved?.pin ?? own?.model ?? base.model, effort: c.effort ?? own?.effort ?? base.effort }
}

function arrange(c: Case, r: Road, own: boolean): Run {
  const lane = laneOf(r)
  const run = runOf(c, lane)
  const byLane = lane && c.words !== "placed"
  if (c.route) r.add(`route:${run.route}`, "You picked it.", "أنت اخترته.")
  else if (actionOf(c)?.route) r.add(`route:${run.route}`, "The quick action names it.", "يسمّيها الإجراء السريع.")
  else if (byLane) r.add(`route:${run.route}`, "The lane asks for it.", "يطلبه المسار.")
  else r.add(`route:${run.route}`, "Nothing named another, and a chat starts with a plan.", "لم يُسمَّ غيرها، والمحادثة تبدأ بخطة.")
  if (own) {
    r.add("model:own", "Claude's models are not used, so a lane's model does not count here.", "لا تُستخدم نماذج Claude، فلا أثر هنا لنموذج المسار.")
    return run
  }
  const by = c.model || c.effort ? ["Your pick wins over the lane and the route.", "اختيارك يسبق المسار والطريقة."] : c.saved?.pin ? ["Settings fixes the model for every run.", "تثبّت الإعدادات النموذج لكل عمل."] : lane && c.saved?.lanes[lane] ? ["You saved this for the lane.", "حفظت هذا للمسار."] : lane ? ["The lane sets the model and the effort.", "يحدد المسار النموذج والجهد."] : ["The route sets the model and the effort.", "تحدد الطريقة النموذج والجهد."]
  r.add(`model:${run.model}`, by[0]!, by[1]!, { value: EFFORT[run.effort] })
  return run
}

function tools(c: Case, r: Road, to: "claude" | "free" | "agent" | "seat"): void {
  if (to === "seat") return
  if (to === "agent") return r.add("tool:code", "It works in the repo's folder with its own tools.", "يعمل في مجلد المستودع بأدواته.")
  const lane = LANES.find((l) => l.id === laneOf(r))
  for (const id of lane?.tools ?? ["knowledge", "code"]) r.add(`tool:${id}`, lane ? "Usual for this lane." : "Usual when no lane is named.", lane ? "معتاد في هذا المسار." : "معتاد حين لا يُسمّى مسار.")
  if (c.record) r.add("tool:crm", "The record is in the CRM.", "السجل في سجلات العملاء.")
}

function ending(c: Case, r: Road, run: Run): void {
  if (run.route === "plan" && c.door !== "stage") {
    r.add("end:plan", "It proposes. Nothing changes until you accept.", "يقترح. ولا يتغير شيء حتى تعتمد.")
    if (c.words === "loose") r.add("end:questions", "It may ask before it plans.", "قد يسأل قبل أن يخطط.", { weight: 0.5 })
  } else r.add("end:answer", "The answer streams in.", "تصل الإجابة تباعاً.")
  if (c.door === "hold") r.add("end:spoken", "You spoke, so it reads a short summary.", "تكلمت، فيقرأ لك ملخصاً قصيراً.")
  if (!c.record && c.door !== "stage") r.add("end:next", "A guess at your next message waits in grey.", "تنتظر رسالتك التالية المحتملة بالرمادي.", { weight: 0.5 })
}

/** What went through the gate leaves a line, whatever came of it. A stage's chat and a typed /skill do not. */
function ledger(c: Case, r: Road): void {
  if (c.door !== "stage" && c.words !== "skill") r.add("end:ledger", "The result is kept and teaches the gate.", "تُحفظ النتيجة وتعلّم البوابة.")
}

function long(c: Case, r: Road, priv: boolean): void {
  r.add("pay:long", "It asks you first. Then it runs without you, step by step, for up to 8 hours.", "يسألك أولاً. ثم يعمل دونك خطوة بخطوة حتى 8 ساعات.")
  if (c.record) return r.stop("A long run writes to an issue, so a chat with a client record cannot start one.", "العمل الطويل يكتب على قضية، فلا تبدؤه محادثة فيها سجل عميل.")
  if (!c.repo) return r.stop("A long run needs a repo. Pick one.", "العمل الطويل يحتاج مستودعاً. اختر واحداً.")
  if (priv && c.free) return r.stop("Private work never goes to a free model.", "العمل الخاص لا يذهب أبداً إلى نموذج مجاني.")
  if (!c.free) {
    r.add("pay:plan", priv ? "Private work runs on your own Claude." : "You chose your own plan for it.", priv ? "العمل الخاص يعمل على Claude الخاص بك." : "اخترت له اشتراكك.")
    r.add("model:sonnet", "The build lane of kun's engine runs each step.", "مسار البناء في محرك كُن ينفّذ كل خطوة.", { value: EFFORT.medium })
    r.add("who:claude", "One step at a time, in the repo's folder.", "خطوة بعد أخرى، في مجلد المستودع.")
  } else {
    r.add("pay:free", "Free, which is also what a long run takes when no plan is picked.", "مجاني، وهو أيضاً ما يأخذه العمل الطويل حين لا تختار اشتراكاً.")
    r.add("model:own", "The free pool picks the model.", "تختار المجموعة المجانية النموذج.")
    r.add("who:free", "A step that fails twice gets one try on your own Claude.", "الخطوة التي تفشل مرتين تأخذ محاولة واحدة على Claude الخاص بك.")
  }
  for (const id of ["code", "tests", "github"]) r.add(`tool:${id}`, "Every step leaves its proof on the issue.", "كل خطوة تترك دليلها على القضية.")
  r.add("end:issue", "The issue holds the plan, the steps and the proof.", "تحمل القضية الخطة والخطوات والدليل.")
}

/** Claude at its limit: your own work waits, the rest climbs the ladder once (chat/fallback.rs ladder_after). */
function ladder(r: Road): void {
  r.add("pay:free", "Claude is at its limit and Fallback is on Auto.", "بلغ Claude حدّه، والبديل على «تلقائي».")
  r.add("model:own", "A free route picks its own model.", "المسار المجاني يختار نموذجه.")
  r.add("who:free", "The first rung of the ladder. A note says it ran here.", "أول درجة في السلّم. ويقول سطر إنه عمل هنا.")
  for (const a of [...OTHERS, "seat"]) r.add(`who:${a}`, "Next, if the rung before it fails.", "التالي إن فشلت الدرجة السابقة.", { weight: 0.3 })
}

export function after(c: Case, r: Road): void {
  const priv = isPrivate(c)
  if (c.long && c.agent === "kun") return long(c, r, priv)
  ledger(c, r)
  const other = c.agent !== "kun"
  // The data gate (chat/class.rs private_allowed): private work runs on your own Claude, or not at all.
  if (priv && (other || c.free)) {
    if (c.free) r.add("pay:free", "Free is on for this chat.", "المجاني مفعّل في هذه المحادثة.", { weight: 0.5 })
    return r.stop("This is private work, so it runs only on your own Claude. It is refused before anything leaves.", "هذا عمل خاص، فلا يعمل إلا على Claude الخاص بك. ويُرفض قبل أن يخرج شيء.")
  }
  if (other) {
    const run = arrange(c, r, true)
    r.add(`who:${c.agent}`, c.agent === "seat" ? "A signed-in chat site answers. Text in, text out." : "It answers on its own sign-in.", c.agent === "seat" ? "يجيب موقع محادثة مسجّل. نص يدخل ونص يخرج." : "يجيب بتسجيل دخوله.")
    tools(c, r, c.agent === "seat" ? "seat" : "agent")
    return ending(c, r, run)
  }
  if (c.free) {
    r.add("pay:free", "You chose free for this chat.", "اخترت المجاني لهذه المحادثة.")
    const run = arrange(c, r, true)
    r.add("who:free", "Claude Code runs on a free route.", "يعمل Claude Code على مسار مجاني.")
    tools(c, r, "free")
    return ending(c, r, run)
  }
  r.add("pay:plan", "Your own Claude sign-in pays.", "يدفع تسجيل دخولك في Claude.", { weight: c.claude === "limit" ? 0.3 : 1 })
  const run = arrange(c, r, false)
  if (c.claude !== "ready" && priv) {
    if (c.claude === "mid") r.add("who:claude", "It worked until the limit came.", "عمل حتى بلغ الحد.")
    return r.stop("Private work waits for your own Claude and goes on by itself when the limit lifts.", "العمل الخاص ينتظر Claude الخاص بك، ويكمل وحده حين يُرفع الحد.")
  }
  if (c.claude !== "limit") r.add("who:claude", c.claude === "mid" ? "It works until the limit comes." : "Your own Claude runs it.", c.claude === "mid" ? "يعمل حتى يبلغ الحد." : "ينفّذه Claude الخاص بك.")
  if (c.claude === "mid") {
    r.add("pay:free", "The same task goes on from where it stopped.", "تكمل المهمة نفسها من حيث توقفت.")
    r.add("who:free", "It takes over with the chat's own history.", "يتولى العمل مع سجل المحادثة نفسه.")
  } else if (c.claude === "limit") ladder(r)
  tools(c, r, c.claude === "ready" ? "claude" : "free")
  ending(c, r, run)
}
