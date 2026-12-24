// docs — the guide, as typed data. Short, plain, second person; en + ar. Add a page by adding an object to PAGES.

import type { Mark } from "./marks.tsx"
import type { ModelId } from "./models.ts"
import type { StepDetail } from "./stations/chat-detail.ts"
import { ISSUES } from "./guide/issues.ts"
import { OFFICE } from "./guide/office.ts"
import { PLUGINS } from "./guide/plugins.ts"
import { REGISTRY } from "./guide/registry.ts"
import { ROOT } from "./guide/root.ts"
import { SESSIONS } from "./guide/sessions.ts"
import { SETTINGS } from "./guide/settings.ts"
import { START } from "./guide/start.ts"
import { TERMINAL } from "./guide/terminal.ts"
import { WALLET } from "./guide/wallet/index.ts"
import { DEPARTMENT } from "./stations/department.ts"
import { DOORS } from "./stations/doors.ts"
import { GABRIEL } from "./stations/gabriel.ts"
import { GATE } from "./stations/gate.ts"
import { COMPUTE_PAGES } from "./stations/compute/index.ts"
import { FALLBACKS_PAGES } from "./stations/fallbacks.ts"
import { TOKEN_POOL_PAGES } from "./stations/token-pool/index.ts"
import { LANES_PAGES } from "./stations/lanes.ts"
import { LEDGER } from "./stations/ledger.ts"
import { PASSES_PAGES } from "./stations/passes.ts"
import { PROMPT } from "./stations/prompt.ts"
import { STEPS } from "./stations/steps.ts"
import { OUTREACH_LINE } from "./stations/outreach-line.ts"
import { SOCIAL_LINE } from "./stations/social-line.ts"
import { SUPPORT_LINE } from "./stations/support-line.ts"

export interface Text {
  en: string
  ar: string
}

/** One card of a chain: a name, what it is for in one line, three short points, and the page it opens. */
export interface Station {
  id: string
  page: string
  name: Text
  note: Text
  points: Text[]
}

/** Cards in a row, and the dashed way back that runs between two of them (`from` and `to` are station indexes). */
export interface ChainData {
  stations: Station[]
  feedback: { name: Text; note: Text; from: number; to: number }
}

/** A titled link and who it is by. */
export interface LinkRow {
  text: Text
  by: Text
  url: string
}

/** A person's card: the photo (under public/), who they are, a few lines, links and the photo's credit. */
export interface Person {
  photo: string
  name: Text
  role: Text
  lines: Text[]
  credit: Text
  links: LinkRow[]
}

export interface Block {
  /** A short heading above the lines (optional). */
  head?: Text
  /** Paragraphs. */
  lines?: Text[]
  /** A list of steps or items; each is one line. */
  items?: Text[]
  /** Pages as cards, each with a mark, a name (the page's own title) and one line. A click opens the page. */
  cards?: PageCard[]
  /** One choice of several behind a select: the first is drawn until another is picked, and its blocks follow this one (article.tsx). */
  picker?: Choice[]
  /** Models as cards, each with what it is set to; one that can be changed opens its control (model-panel.tsx). */
  models?: ModelId[]
  /** A flowchart drawn under the lines (flow.tsx). */
  flow?: FlowStep[]
  /** One long flowchart in named parts. Each part starts a new column at the top; the path runs through all of them. */
  phases?: Phase[]
  /** What each card of the chart tells in its dialog, by the card's English text (step-dialog.tsx). A chart without it has no dialogs. */
  details?: Record<string, StepDetail>
  /** A drawn network (lanes-map.tsx, passes-map.tsx, chat-net.tsx). */
  network?: "lanes" | "passes" | "chat"
  /** Solution tracking: each row is one behaviour, the code that does it, and whether it works today. */
  track?: Track[]
  /** A slot the host page fills with a live widget (the Wallet); not drawn when the host gives none. */
  live?: string
  /** A chain of cards with its way back (order.tsx). */
  chain?: ChainData
  person?: Person
  /** A quiet list of links. */
  links?: LinkRow[]
  /** A Discuss line that starts a plan-only chat about the whole page (slots.tsx `DiscussPage`, discuss-pure.ts `pagePrompt`). */
  discuss?: boolean
}

export interface Choice {
  id: string
  title: Text
  lead: Text
  blocks: Block[]
}

export interface Phase {
  head: Text
  steps: FlowStep[]
}

export interface PageCard {
  /** The page's id. */
  page: string
  text: Text
  /** A brand's own mark (`/logos/<file>`), or a line icon (marks.tsx) for what has none. */
  mark: `/logos/${string}` | Mark
}

/** Where a behaviour stands: it works in the code today, it is a known gap, or it is planned for later. */
export type Status = "works" | "gap" | "planned"

/**
 * One box of a flowchart. A sequence reads top to bottom; a box with `branches` is a question, and each branch is a
 * labelled column of its own. Branches that do not end (`end` / `fail`) meet again at the box after the question.
 */
export interface FlowStep {
  /** `start`, `end` and `fail` are pills, `ask` is a diamond, `step` is a box. */
  kind: "start" | "step" | "ask" | "end" | "fail"
  text: Text
  /** The file (and line) that does this step. */
  code?: string
  status?: Status
  /** One muted line under the text: what you see, how long it takes. */
  note?: Text
  /** The model that does the step, or `none` when plain code does. */
  model?: ModelId | "none"
  branches?: { label: Text; steps: FlowStep[] }[]
}

export interface Track {
  text: Text
  code: string
  status: Status
}

export interface Page {
  id: string
  title: Text
  /** One sentence under the title. */
  lead: Text
  blocks: Block[]
  /** The banner's own title, when it differs from the index title. */
  heading?: Text
  /** A drawn view rendered in place of `blocks` (the orderchain). */
  view?: "order"
  /** The id of the page this one sits under; the index indents it beneath its parent. */
  parent?: string
}

export const copy = {
  title: { en: "Docs", ar: "الوثائق" },
} as const

export const PAGES: Page[] = [
  {
    id: "order",
    title: { en: "Orderchain", ar: "سلسلة الترتيب" },
    lead: {
      en: "Every request takes the same path, whichever door it comes through. The gate places it, Gabriel splits the big ones, a department does the work, and the ledger keeps the proof and makes the gate smarter.",
      ar: "كل طلب يسلك المسار نفسه، من أي باب دخل. البوابة تحدد وجهته، وجبريل يقسّم الكبير منه، والقسم ينجز العمل، والسجل يحفظ الدليل ويزيد البوابة ذكاءً.",
    },
    blocks: [],
    view: "order",
  },
  // ---- the seven stations of the orderchain (databayt/machine#72): one page each, opened from the chain figure or the index ----
  ...DOORS,
  ...GATE,
  ...LANES_PAGES,
  ...FALLBACKS_PAGES,
  ...PASSES_PAGES,
  ...PROMPT,
  ...GABRIEL,
  ...DEPARTMENT,
  ...STEPS,
  ...LEDGER,
  // ---- Compute: power, hardware to buy, a cluster to build, cloud to use, the team's laptops (databayt/machine#235) ----
  ...COMPUTE_PAGES,
  // ---- the Support line (databayt/machine#137, kun#341): a school's question from a door to the ledger, then the MCP and the five parts ----
  ...SUPPORT_LINE,
  // ---- the Social and Outreach lines (databayt/machine#175, kun#376): the same long-chart pattern, with live controls on their cards ----
  ...SOCIAL_LINE,
  ...OUTREACH_LINE,
  // ---- the guide's folders, in the order of the app's own menu: one file each in guide/ (a folder is a page others name as `parent`) ----
  ...START,
  ...ISSUES,
  ...SESSIONS,
  ...TERMINAL,
  ...PLUGINS,
  ...ROOT,
  ...REGISTRY,
  ...SETTINGS,
  // ---- the free token pool, under Settings → Model: its sources, how the home chat reaches it, a week of use and what to fix (databayt/machine#255) ----
  ...TOKEN_POOL_PAGES,
  ...OFFICE,
  ...WALLET,
]

/** The pages that sit directly under `id`, in reading order. */
export const childrenOf = (id: string, pages: Page[] = PAGES): Page[] => pages.filter((p) => p.parent === id)

/** How deep a page sits: 0 for a top page, 1 under it, 2 under that. A missing parent stops the climb. */
export const depthOf = (page: Page, pages: Page[] = PAGES): number => {
  let depth = 0
  let at: Page | undefined = page
  while (at?.parent && depth < 16) {
    at = pages.find((p) => p.id === at!.parent)
    if (at) depth += 1
  }
  return depth
}

/** The ids from a top page down to `id`, in order: the selection of the columns view climbs `parent` once. */
export const pathOf = (id: string, pages: Page[] = PAGES): string[] => {
  const path: string[] = []
  let at = pages.find((p) => p.id === id)
  while (at && path.length < 16) {
    path.unshift(at.id)
    at = at.parent ? pages.find((p) => p.id === at!.parent) : undefined
  }
  return path
}
