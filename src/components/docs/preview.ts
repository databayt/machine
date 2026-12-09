// docs/preview — the message as it stands at each step of the Chat flow, for one sentence. Pure but for the three reads it is handed
// (node --test src/components/docs/preview.test.ts).
//
// It runs the REAL `runPrepare` (gate/prepare.ts) with every dependency a read or a no-op, so nothing is sent, saved or learned and no model
// is called:
//   packs, categories  reads: the packs of the departments and the task categories, as the gate scores them.
//   read               Rust's reader (`plugin:intent|read`): it only analyses the text. Wrapped here to keep its first answer (the filled details).
//   record             a no-op that writes nothing and answers null, so the ledger gets no line and the id is empty.
//   refine             absent: no Sonnet call. front: absent: no Haiku and no 2B. splitAllowed: absent. No vocabulary is learned (the
//                      learner lives in the ledger, which is never reached).
// A preview therefore shows what the gate and the request builder make of the sentence, and says plainly that a first layer, a refine or
// a brief may still change it in a real send.
import { makeCtx } from "../chat/context-vector.ts"
import type { GatePack, CategoryFile, LedgerLine } from "../gate/types.ts"
import { runPrepare, type PrepareInput, type PrepareIO } from "../gate/prepare.ts"
import { awareness } from "../gabriel/intent-pure.ts"
import type { AwarenessContext } from "../gabriel/intelligence.ts"
import type { IntentReading, IntentRequest } from "../intent/types.ts"
import type { BoardSprint } from "../pack/types.ts"
import type { TeamResponse } from "../network/types.ts"
import type { Text } from "./config.ts"

/** The five stages a typed sentence goes through, in order. */
export type StageId = "typed" | "corrected" | "reading" | "awareness" | "request"
/** Where a card of the chart sits: at a stage of the message, before it exists (the home, the scene, the control room) or after it is sent. */
export type Place = StageId | "before" | "after"

export interface Stage {
  id: StageId
  name: Text
  /** One line: what this stage is. */
  note: Text
  /** The part this step added to the message (marked in the view with a word and a heavier title, never by colour alone). */
  added?: boolean
}

const T = (en: string, ar: string): Text => ({ en, ar })

export const STAGES: readonly Stage[] = [
  { id: "typed", name: T("What you typed", "ما كتبته"), note: T("Your words, exactly.", "كلماتك كما هي.") },
  { id: "corrected", name: T("Corrected", "بعد التصحيح"), note: T("The dictionary's whole-word fixes.", "تصحيحات القاموس للكلمات الكاملة.") },
  { id: "reading", name: T("What the gate understood", "ما فهمته البوابة"), note: T("The department, the formula and the details it found or still needs.", "القسم والصيغة والتفاصيل التي وجدتها أو ما زالت تحتاجها.") },
  { id: "awareness", name: T("What Kun knows", "ما يعرفه كُن"), note: T("The sprint, your task and who is online.", "السبرنت ومهمتك ومن هو متصل."), added: true },
  { id: "request", name: T("The request", "الطلب"), note: T("What the agent is asked.", "ما يُطلب من الوكيل.") },
]

/**
 * Every card of the Chat chart (stations/chat-chart.ts, by its English text) and the stage of the message it belongs to. A card of the
 * home screen, the scene or the control room is `before`; a card of Run and Answer is `after`, but the one that starts the work is where
 * the awareness block is added. preview.test.ts checks that no card is missing and none is left over.
 */
export const STAGE_OF: Record<string, Place> = {
  // 1. The home opens
  "You open Kun": "before",
  "It gathers what you may want": "before",
  "It shows the best three": "before",
  "Tap one, or go on": "before",
  // 2. Set the scene
  Department: "before",
  Repo: "before",
  "Sub-department": "before",
  Block: "before",
  // 3. The control room
  "Press the gear": "before",
  "Work here, or ask for something new?": "before",
  "Open a tab and do it": "before",
  "Fine-tune it in the New tab": "request",
  "Send it as it is?": "request",
  "The round button sends it": "request",
  "Tab puts it in the box": "request",
  // 4. Type
  "Grey words finish your line": "typed",
  "It reads your intent": "reading",
  "Spelling is fixed as you go": "corrected",
  "Names are underlined": "reading",
  "A ready formula is offered": "reading",
  "Type @ for files": "typed",
  "Type / for commands": "typed",
  "Refine rewrites it": "request",
  // 5. Speak and attach
  "Tap the mic and speak": "typed",
  "Known names are put right": "corrected",
  "Hearing mistakes are fixed": "corrected",
  "Press + to attach": "typed",
  // 6. Press Enter
  "Is it a command?": "typed",
  "It is answered on the spot": "after",
  "Does a first message name a formula?": "reading",
  "The formula asks, then runs": "reading",
  "“Ask Codex to …” moves it": "typed",
  "Which message is it?": "typed",
  "Corrected and recorded": "corrected",
  "Straight to Run": "request",
  "It goes through the gate": "reading",
  // 7. Understand
  "The gate reads every word": "reading",
  "Did it leave something open?": "reading",
  "Nobody else is asked": "reading",
  "The first layer reads it": "reading",
  "What does it decide?": "reading",
  "It answers": "after",
  "Split into steps opens": "after",
  "Nothing changes": "reading",
  "It fills in the rest": "reading",
  "Few or unclear words get a brief": "request",
  "The request is built": "request",
  // 8. Run
  "Is it private work for someone other than Claude?": "after",
  "It is refused": "after",
  "Who answers": "after",
  "The route picks the model": "after",
  "Is Claude available?": "after",
  "Others take over": "after",
  "The work starts": "awareness",
  // 9. Answer
  "The answer streams in": "after",
  "How does it end?": "after",
  "Accept starts the work": "after",
  "Answer card by card": "after",
  "Retry sends it again": "after",
  "A folded line tells the story": "after",
  "Edit or ask again": "after",
  "The next message waits in grey": "after",
  "It can speak": "after",
  "The ledger learns": "after",
}

/** The place of a card, by its English text; null for a card the table does not know. */
export const placeOf = (card: string): Place | null => STAGE_OF[card] ?? null

// ---- running the gate --------------------------------------------------------------------------------------------------------------

/** The three reads a preview is handed: the packs and categories as the gate scores them, and Rust's reader. None of them writes. */
export interface PreviewDeps {
  packs: () => Promise<GatePack[]>
  categories: () => Promise<CategoryFile>
  /** Rejects outside the app or when Rust refuses the text (the preview then shows the plain words). */
  read: (request: IntentRequest) => Promise<IntentReading>
}

/** Where the sentence is typed: the department and repo picked in Settings, and the language of the page. */
export interface PreviewEnv {
  dept: string
  repo: string | null
  lang: "en" | "ar"
}

/** What the gate understood of the sentence. */
export interface Understood {
  /** The department the words picked, or null when the one selected stands. */
  picked: string | null
  dept: string
  formula: string | null
  sub: string | null
  route: string | null
  repo: string | null
  /** The task category (such as `debugging`), or null. */
  category: string | null
  /** Ids of the details that are filled. */
  filled: string[]
  /** The details still missing, as the gate says them. */
  missing: { id: string; label: string }[]
  /** Few or unclear words: a real send would ask for a brief. */
  loose: boolean
}

export interface Preview {
  typed: string
  corrected: string
  fixes: { from: string; to: string }[]
  /** Null when Rust could not read the text (outside the app, or a text over its limit). */
  understood: Understood | null
  /** The request the agent would be asked, without awareness and before any first layer, refine or brief. */
  request: string
}

/** The gate's input for a preview: a first message, `full` mode, and none of the optional doors a model or a store hides behind. */
export function previewInput(text: string, env: PreviewEnv): PrepareInput {
  return { raw: text, source: "typed", selectedDept: env.dept, repo: env.repo, lang: env.lang, catalog: [], mode: "full" }
}

/** The gate's reads for a preview. `record` writes nothing and says so (null: the id stays empty). Nothing here can reach a model. */
export function previewIO(deps: PreviewDeps, seen?: (r: IntentReading) => void): PrepareIO {
  return {
    packs: deps.packs,
    categories: deps.categories,
    read: async (r) => {
      const out = await deps.read(r)
      seen?.(out)
      return out
    },
    record: async (_line: LedgerLine) => null,
  }
}

/** Runs the real gate on `text` and reads off what it made. Never rejects. */
export async function runPreview(text: string, env: PreviewEnv, deps: PreviewDeps): Promise<Preview> {
  const seen: { first: IntentReading | null } = { first: null }
  try {
    const p = await runPrepare(previewInput(text, env), previewIO(deps, (r) => void (seen.first ??= r)))
    const first = seen.first
    const g = p.gate
    return {
      typed: text,
      corrected: g.corrected,
      fixes: g.fixes,
      // A gate that read nothing has no formula, no category and nothing missing: it is the plain send.
      understood: first
        ? {
            picked: g.dept,
            dept: g.usedDept,
            formula: g.formula,
            sub: g.sub,
            route: g.route,
            repo: g.workRepo,
            category: p.task.category?.id ?? null,
            filled: first.filled,
            missing: p.task.missing.map((m) => ({ id: m.id, label: m.label })),
            loose: g.loose,
          }
        : null,
      request: p.prompt,
    }
  } catch {
    return { typed: text, corrected: text, fixes: [], understood: null, request: text }
  }
}

// ---- awareness ---------------------------------------------------------------------------------------------------------------------

/** What the page knows about the company: the sprint of the department, the team and the person's login. All three are reads. */
export interface Facts {
  login: string
  sprint: BoardSprint | null
  team: TeamResponse | null
}

/** One short fact of the awareness block. */
export interface AwareRow {
  kind: "sprint" | "task" | "related" | "team"
  text: string
}

/** The snapshot the app would pass to a new chat (`awareness()` of gabriel/intent-pure.ts), for this sentence. */
export function awarenessOf(text: string, env: PreviewEnv, facts: Facts, at: Date = new Date()): AwarenessContext {
  const ctx = makeCtx({ dept: env.dept, repo: env.repo ?? "", lang: env.lang })
  return awareness(ctx, facts.login, at, { sprint: facts.sprint, team: facts.team, text })
}

/**
 * The snapshot as short rows. A private task is named by its number only: `awareness()` already leaves its title null, and a title
 * is never put back here. The rows are the facts, not the block's wording (Rust writes that, in gabriel/aware.rs).
 */
export function awareRows(a: AwarenessContext, lang: "en" | "ar"): AwareRow[] {
  const ar = lang === "ar"
  const rows: AwareRow[] = []
  if (a.sprint) {
    const left = a.sprint.daysLeft
    const days = ar ? (left === 0 ? "اليوم الأخير" : left === 1 ? "باقي يوم" : left === 2 ? "باقي يومان" : `باقي ${left} أيام`) : left === 0 ? "last day" : `${left} day${left === 1 ? "" : "s"} left`
    rows.push({ kind: "sprint", text: `${ar ? "السبرنت" : "Sprint"} ${a.sprint.number}${ar ? "،" : ","} ${days}${a.sprint.goal ? `: ${a.sprint.goal}` : ""}` })
  }
  if (a.task) rows.push({ kind: "task", text: `${ar ? "مهمتك" : "Your task"}: ${a.task.ref}${a.task.title ? ` ${a.task.title}` : ""}${a.task.due ? ` (${a.task.due})` : ""}` })
  if (a.related) rows.push({ kind: "related", text: `${ar ? "ربما متصلة، تأكد" : "Possibly related, confirm"}: ${a.related.ref} ${a.related.title}` })
  if (a.team && a.team.online.length > 0) rows.push({ kind: "team", text: `${ar ? "متصلون الآن" : "Online now"}: ${a.team.online.join(ar ? "، " : ", ")}` })
  return rows
}

// ---- the example outside the app -----------------------------------------------------------------------------------------------------

/** A fixed example for a browser, where nothing can be read: the sentence, what the gate made of it, and the facts. It says it is an example. */
export function exampleOf(lang: "en" | "ar"): { preview: Preview; rows: AwareRow[] } {
  const ar = lang === "ar"
  const typed = ar ? "اصلح صفحه الدخول في هوغورتس" : "fix the login pgae in hogwarts"
  const corrected = ar ? "اصلح صفحة الدخول في هوغورتس" : "fix the login page in hogwarts"
  return {
    preview: {
      typed,
      corrected,
      fixes: ar ? [{ from: "صفحه", to: "صفحة" }] : [{ from: "pgae", to: "page" }],
      understood: { picked: "tech", dept: "tech", formula: "tech.debug", sub: "web", route: "plan", repo: "hogwarts", category: "debugging", filled: ["where"], missing: [{ id: "symptom", label: ar ? "ما الذي يفشل وكيف يظهر" : "what fails and how it shows" }], loose: false },
      request: ar
        ? `## المهمة\n${corrected}\n\n## السياق\n- المستودع: hogwarts\n- ينقص: ما الذي يفشل وكيف يظهر\n\n## النتيجة\nالسبب والإصلاح.`
        : `## Task\n${corrected}\n\n## Context\n- Repo: hogwarts\n- Missing: what fails and how it shows\n\n## Result\nThe cause and the fix.`,
    },
    rows: ar
      ? [
          { kind: "sprint", text: "السبرنت 12، باقي 3 أيام: إطلاق مدرسة جديدة" },
          { kind: "task", text: "مهمتك: databayt/hogwarts#1234" },
          { kind: "team", text: "متصلون الآن: علي، مريم" },
        ]
      : [
          { kind: "sprint", text: "Sprint 12, 3 days left: launch a new school" },
          { kind: "task", text: "Your task: databayt/hogwarts#1234" },
          { kind: "team", text: "Online now: Ali, Mariam" },
        ],
  }
}
