// docs/stations/sub-pages — the four pages every running sub-department has, under the same one-word names: Sprint, Queue, Jobs, Prompts.
// The ready requests are its prompts, so they open from Prompts.
import type { Block, FlowStep, Page, PageCard, Text } from "../config.ts"
import { C, T } from "./helpers.ts"
import { sprintRunId, sprintRunPage, STANDARD_PROMPT, type RunCase, type SprintPlan } from "./sprint-run.ts"

export interface SubPages {
  sprint: { plan: SprintPlan; first: RunCase }
  /** `pages`: the folders under Queue (Outreach: a brand, then its lanes). */
  queue: { lead: Text; flow: FlowStep[]; blocks: Block[]; cards?: PageCard[]; pages?: Page[] }
  jobs: { lead: Text; flow: FlowStep[]; blocks: Block[] }
  /** The ready requests: their cards and their pages, in the same order. */
  prompts: { cards: PageCard[]; pages: Page[] }
}

/** The cards the sub-department's own page opens with, in the order of the pages. */
export const subCards = (parent: string): PageCard[] => [
  C(sprintRunId(parent), "Workflow", "The goal, the epics, what done means, and how it runs itself.", "الهدف، والملاحم، وتعريف الإنجاز، وكيف يعمل وحده."),
  C(`${parent}-queue`, "ListChecks", "What waits to go out, and what you can do with it.", "ما ينتظر الخروج، وما يمكنك فعله به."),
  C(`${parent}-jobs`, "clock", "What runs on its own, and when.", "ما يعمل وحده، ومتى."),
  C(`${parent}-prompts`, "FileText", "The ready requests, and the standard prompt of an issue.", "الطلبات الجاهزة، والأمر القياسي للقضية."),
]

export const subPages = (parent: string, sub: Text, of: SubPages): Page[] => {
  const prompts = `${parent}-prompts`
  return [
    sprintRunPage(parent, sub, of.sprint.plan, of.sprint.first),
    {
      id: `${parent}-queue`,
      parent,
      title: T("Queue", "الطابور"),
      lead: of.queue.lead,
      blocks: [
        ...(of.queue.cards ? [{ head: T("The brands", "العلامات"), cards: of.queue.cards }] : []),
        { head: T("The way through the queue", "الطريق في الطابور"), flow: of.queue.flow },
        ...of.queue.blocks,
      ],
    },
    ...(of.queue.pages ?? []),
    {
      id: `${parent}-jobs`,
      parent,
      title: T("Jobs", "المهام"),
      lead: of.jobs.lead,
      blocks: [{ head: T("The week", "الأسبوع"), flow: of.jobs.flow }, ...of.jobs.blocks],
    },
    {
      id: prompts,
      parent,
      title: T("Prompts", "الأوامر"),
      lead: T("Say one of these, or let the sprint write its own.", "قل أحد هذه، أو دع السبرنت يكتب أمره."),
      blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: of.prompts.cards }, STANDARD_PROMPT],
    },
    ...of.prompts.pages.map((p) => ({ ...p, parent: prompts })),
  ]
}
