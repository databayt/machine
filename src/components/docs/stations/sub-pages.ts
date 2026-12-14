// docs/stations/sub-pages — the four pages every running sub-department has, under the same one-word names: Sprint, Queue, Jobs, Prompts.
// The ready requests are its prompts, so they open from Prompts.
import type { Block, Choice, FlowStep, Page, PageCard, Text } from "../config.ts"
import { C, choices, T } from "./helpers.ts"
import { sprintRunId, sprintRunPage, STANDARD_PROMPT, type RunCase, type SprintPlan } from "./sprint-run.ts"

export interface SubPages {
  sprint: { plan: SprintPlan; first: RunCase }
  /** The way through the queue, or a select (Outreach: the brand) whose choice draws its own. */
  queue: { lead: Text; blocks: Block[] } & ({ flow: FlowStep[]; picker?: never } | { picker: Choice[]; flow?: never })
  jobs: { lead: Text; flow: FlowStep[]; blocks: Block[] }
  /** The ready requests, one page each: Prompts shows them behind a select. */
  prompts: Page[]
}

/** The cards the sub-department's own page opens with, in the order of the pages. */
export const subCards = (parent: string): PageCard[] => [
  C(sprintRunId(parent), "Workflow", "The goal, the epics, what done means, and how it runs itself.", "الهدف، والملاحم، وتعريف الإنجاز، وكيف يعمل وحده."),
  C(`${parent}-queue`, "ListChecks", "What waits to go out, and what you can do with it.", "ما ينتظر الخروج، وما يمكنك فعله به."),
  C(`${parent}-jobs`, "clock", "What runs on its own, and when.", "ما يعمل وحده، ومتى."),
  C(`${parent}-prompts`, "FileText", "The ready requests, and the standard prompt of an issue.", "الطلبات الجاهزة، والأمر القياسي للقضية."),
]

export const subPages = (parent: string, sub: Text, of: SubPages): Page[] => [
  sprintRunPage(parent, sub, of.sprint.plan, of.sprint.first),
  {
    id: `${parent}-queue`,
    parent,
    title: T("Queue", "الطابور"),
    lead: of.queue.lead,
    blocks: [
      of.queue.picker ? { head: T("Brand", "العلامة"), picker: of.queue.picker } : { head: T("The way through the queue", "الطريق في الطابور"), flow: of.queue.flow },
      ...of.queue.blocks,
    ],
  },
  {
    id: `${parent}-jobs`,
    parent,
    title: T("Jobs", "المهام"),
    lead: of.jobs.lead,
    blocks: [{ head: T("The week", "الأسبوع"), flow: of.jobs.flow }, ...of.jobs.blocks],
  },
  {
    id: `${parent}-prompts`,
    parent,
    title: T("Prompts", "الأوامر"),
    lead: T("Say one of these, or let the sprint write its own.", "قل أحد هذه، أو دع السبرنت يكتب أمره."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), picker: choices(of.prompts) }, STANDARD_PROMPT],
  },
]
