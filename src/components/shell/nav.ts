// shell — the one navigation tree (the sidebar, the menu footer and the Settings cards read it) and
// the pure function that turns the address into "where am I". No React here, so node can test it.
import type { Copy } from "../chat/config.ts"
import { APP_STAGES, APPS } from "../apps/registry.ts"
import { BOXES as CALENDAR_BOX_LIST, copy as calendarCopy, VIEWS as CALENDAR_VIEW_LIST } from "../calendar/config.ts"
import { copy } from "../menu/config.ts"
import { MAILBOXES, copy as mailCopy } from "../mail/config.ts"
import { allFolderOf, allQuery, boxOf, isAllBox, mailQuery } from "../mail/pure.ts"
import { copy as pointsCopy } from "../points/config.ts"
import { CONNECTORS } from "../plugins/registry.ts"
import { viewOf as supportView } from "../support/pure.ts"
import type { Stage, StepStatus } from "../readiness/types.ts"

export type ParentId = "issues" | "sessions" | "terminal" | "plugins" | "root" | "registry" | "support" | "settings" | "docs" | "mathematics" | "calendar" | "messages" | "notes" | "contacts" | "repositories"

export interface NavNode {
  id: string
  /** A translated pair, or a literal (folder names, stage titles already resolved). */
  label: Copy | string
  href: (lang: string) => string
  /** A muted count after the label (`done/total`). */
  hint?: string
  children?: NavNode[]
}

export interface Trail {
  parent: ParentId | null
  /** Level 1 id: a stage, a folder, a Settings view. */
  child: string | null
  /** Level 2 id: a step, a catalog item. */
  leaf: string | null
}

/** The `.claude` folders Root lists inside `.claude`, in order (`mcp` is Plugins now). */
export const CLAUDE_DIRS = ["skills", "agents", "rules", "hooks", "departments"] as const

/** The home folders of the native agents, as Root shows them (the terminal's agents, in its order). */
export const AGENT_DIRS = [".claude", ".codex", ".gemini", ".opencode", ".hermes"] as const
export type ClaudeDir = (typeof CLAUDE_DIRS)[number]

/** The registry type each folder shows. */
const TYPE_OF_DIR: Record<ClaudeDir, string> = {
  skills: "skill",
  agents: "agent",
  rules: "rule",
  hooks: "hook",
  departments: "pack",
}

export const typeOfDir = (dir: string): string | null => TYPE_OF_DIR[dir as ClaudeDir] ?? null

/** The folder an item id (`skill:funnel`) lives in. */
export function dirOfItem(id: string): ClaudeDir | null {
  const type = id.split(":")[0]
  return CLAUDE_DIRS.find((d) => TYPE_OF_DIR[d] === type) ?? null
}

/** The part of an item id after the colon. */
export const itemName = (id: string): string => (id.includes(":") ? id.slice(id.indexOf(":") + 1) : id)

/** A readiness stage's id in the tree and the trail: `stage:repos` (Settings has its own `agents` and `engine`). */
export const STAGE = "stage:"
export const isStage = (id: string | null | undefined): id is string => !!id && id.startsWith(STAGE)
export const stageId = (id: string): string => (isStage(id) ? id.slice(STAGE.length) : id)

/** `/ar/setup/` → { lang: "ar", rest: "/setup" } */
export function splitPath(pathname: string): { lang: string; rest: string } {
  const [, lang = "", ...more] = pathname.replace(/\/+$/, "").split("/")
  return { lang, rest: more.length ? `/${more.join("/")}` : "" }
}

type Params = { get(name: string): string | null }

const SETTINGS_ROUTES: Record<string, string> = { "/model": "model", "/agents": "agents", "/config": "config", "/health": "health", "/engine": "engine" }

/** Where the address is in the tree. Anything outside the six parents (the chat, a typo) is all null. */
export function trailOf(pathname: string, params: Params): Trail {
  const { rest } = splitPath(pathname)
  const none: Trail = { parent: null, child: null, leaf: null }
  if (rest === "/issues") return { ...none, parent: "issues" }
  if (rest === "/sessions") return { ...none, parent: "sessions" }
  if (rest === "/terminal") return { ...none, parent: "terminal" }
  // Docs (built-in guide) and Wallet (route /mathematics) are pages listed in the sidebar's second column.
  if (rest === "/docs") return { ...none, parent: "docs" }
  // Points is Mathematics' child: the same page, switched in the client by `?view=points`.
  if (rest === "/mathematics") return { ...none, parent: "mathematics", child: params.get("view") === "points" ? "points" : null }
  // The Brainstorm seats live on the Terminal page: an open seat is Terminal's child.
  // Calendar: the view is its child (`?view=day|week|month`), the mailbox its leaf (`?box=hi|sales`).
  if (rest === "/calendar") {
    const view = (CALENDAR_VIEW_LIST as readonly string[]).includes(params.get("view") ?? "") ? params.get("view") : null
    const box = params.get("box") ?? params.get("item")
    return { parent: "calendar", child: view, leaf: view && CALENDAR_BOX_LIST.some((b) => b.id === box) ? box : null }
  }
  // Messages: the mailbox is its child (`?box=hi|sales|all`), the folder (the server's name; a role for `all`) its leaf.
  if (rest === "/messages") {
    const box = params.get("box")
    // All Inboxes / All Sent / All Drafts: `?box=all&folder=inbox|sent|drafts`.
    if (isAllBox(box)) return { parent: "messages", child: "all", leaf: allFolderOf(params.get("folder")) }
    const known = MAILBOXES.some((m) => boxOf(m.address) === box) ? box : null
    return { parent: "messages", child: known, leaf: known ? params.get("folder") || "INBOX" : null }
  }
  // Notes: the open note (`?f=<path>`) is its child. The meeting room (`/meeting`) is reached from an event, not from the tree: no place.
  if (rest === "/notes") return { ...none, parent: "notes", child: params.get("f") || null }
  // Contacts: one flat list per mailbox (`?box=`); no child in the tree.
  if (rest === "/contacts") return { ...none, parent: "contacts" }
  // Repos: its own tab (the org and our references); a tool-row page, no child in the tree.
  if (rest === "/repositories") return { ...none, parent: "repositories" }
  if (rest === "/brainstorm") return { ...none, parent: "terminal", child: params.get("item") || null }
  if (rest === "/setup") {
    const stage = params.get("stage") || null
    // Setup lives inside Settings: a stage is a child (prefixed, as `agents` and `engine` are also Settings pages), a step its leaf.
    return { parent: "settings", child: stage ? `${STAGE}${stage}` : null, leaf: stage ? params.get("step") || null : null }
  }
  if (rest === "/root") {
    const dir = params.get("dir")
    if (dir === ".claude") return { ...none, parent: "root", child: ".claude" }
    // Repos: the Finder over the cloned repositories, the second child under Root.
    if (dir === "repos") return { ...none, parent: "root", child: "repos" }
    // A `.claude` folder: `.claude` is the child, the folder the leaf (an item open under it keeps the folder).
    const known = (CLAUDE_DIRS as readonly string[]).includes(dir ?? "") ? dir : null
    return { parent: "root", child: known ? ".claude" : null, leaf: known }
  }
  if (rest === "/plugins") return { ...none, parent: "plugins", child: params.get("item") || null }
  if (rest === "/registry") return { ...none, parent: "registry", child: params.get("item") || null }
  if (rest === "/support") {
    const view = supportView(params.get("view"))
    return { parent: "support", child: view, leaf: view ? params.get("item") || null : null }
  }
  if (rest === "/settings") return { ...none, parent: "settings", child: params.get("view") === "general" ? "general" : null }
  // Jobs: one job (`?item=<key>`) is its leaf.
  if (rest === "/jobs") return { parent: "settings", child: "jobs", leaf: params.get("item") || null }
  if (rest in SETTINGS_ROUTES) return { ...none, parent: "settings", child: SETTINGS_ROUTES[rest] }
  return none
}

const PARENT_HREF: Record<ParentId, string> = {
  issues: "/issues/",
  sessions: "/sessions/",
  terminal: "/terminal/",
  plugins: "/plugins/",
  root: "/root/",
  registry: "/registry/",
  support: "/support/",
  settings: "/settings/",
  docs: "/docs/",
  mathematics: "/mathematics/",
  calendar: "/calendar/",
  messages: "/messages/",
  notes: "/notes/",
  contacts: "/contacts/",
  repositories: "/repositories/",
}

/** Mathematics' children: Points. The sidebar lists them under Mathematics while it is open (Mathematics itself sits in its second column, not in the tree). */
export const MATHEMATICS_CHILDREN: NavNode[] = [{ id: "points", label: pointsCopy.title, href: (l) => `/${l}/mathematics/?view=points` }]

/** The calendar's address: the view, the day and the mailbox it keeps are all optional (`/calendar/?view=week&d=2026-12-20&box=hi`). */
export function calendarHref(lang: string, q: { view?: string; day?: string; box?: string } = {}): string {
  const parts = [q.view && `view=${q.view}`, q.day && `d=${q.day}`, q.box && `box=${q.box}`].filter(Boolean)
  return `/${lang}/calendar/${parts.length ? `?${parts.join("&")}` : ""}`
}

/**
 * Calendar's levels, listed under it while it is open (it is a tool-row page, like Mathematics, not a
 * tree node): the view first (day, week, month), then the mailbox (hi@, sales@) under the open view.
 * Their `href`s name one level only; a caller that wants to keep the other level, or the day, builds
 * the address with `calendarHref`.
 */
export const CALENDAR_VIEWS: NavNode[] = CALENDAR_VIEW_LIST.map((v) => ({ id: v, label: calendarCopy[v], href: (l: string) => calendarHref(l, { view: v }) }))
export const CALENDAR_BOXES: NavNode[] = CALENDAR_BOX_LIST.map((b) => ({ id: b.id, label: calendarCopy[b.id], href: (l: string) => calendarHref(l, { box: b.id }) }))

/** The messages address: `/messages/?box=hi&folder=Archive` (INBOX is the default and left out; no box means the department's own; `all` spans the mailboxes by role). */
export function messagesHref(lang: string, box?: string, folder?: string): string {
  if (isAllBox(box)) return `/${lang}/messages/${allQuery(folder)}`
  const m = MAILBOXES.find((x) => boxOf(x.address) === box)
  return `/${lang}/messages/${m ? mailQuery(m.address, folder ?? "INBOX") : ""}`
}

/** Messages' first level, listed under it while it is open: the two mailboxes (their folders are dynamic, so the sidebar adds them under the open one). */
export const MESSAGES_BOXES: NavNode[] = MAILBOXES.map((m) => ({
  id: boxOf(m.address),
  label: mailCopy[m.role === "sales" ? "sales" : "general"],
  href: (l: string) => messagesHref(l, boxOf(m.address)),
}))

/** One level up from the address: the leaf goes to its child, a child to its parent, a parent to the chat. */
export function backHref(pathname: string, params: Params): string {
  const { lang } = splitPath(pathname)
  const { parent, child, leaf } = trailOf(pathname, params)
  const home = `/${lang}/`
  if (!parent) return home
  if (leaf && child) {
    if (parent === "settings" && isStage(child)) return `/${lang}/setup/?stage=${encodeURIComponent(stageId(child))}`
    if (parent === "root") {
      // An item goes back to its folder, a folder to `.claude`.
      return params.get("item") ? `/${lang}/root/?dir=${encodeURIComponent(leaf)}` : `/${lang}/root/?dir=.claude`
    }
    if (parent === "settings" && child === "jobs") return `/${lang}/jobs/`
    if (parent === "support") return `/${lang}/support/?view=${encodeURIComponent(child)}`
    if (parent === "calendar") return `/${lang}/calendar/?view=${encodeURIComponent(child)}`
    if (parent === "messages") return messagesHref(lang, child)
  }
  if (child) return `/${lang}${PARENT_HREF[parent]}`
  return home
}

const DONE: StepStatus[] = ["pass", "fixed", "updated"]

/** `done/total` per stage; a step with status `skip` counts in neither number. */
export function stageCounts(steps: { stage: string; status: StepStatus }[]): Record<string, { done: number; total: number }> {
  const out: Record<string, { done: number; total: number }> = {}
  for (const s of steps) {
    if (s.status === "skip") continue
    const c = (out[s.stage] ??= { done: 0, total: 0 })
    c.total += 1
    if (DONE.includes(s.status)) c.done += 1
  }
  return out
}

export interface SettingsChild {
  id: string
  label: Copy
  hint: Copy
  href: (lang: string) => string
  /** Only inside the app. */
  app?: boolean
  /** Only when the profile allows the engine. */
  engine?: boolean
}

/** Settings' children: the same six everywhere (sidebar, footer, cards). */
export const SETTINGS_CHILDREN: SettingsChild[] = [
  { id: "general", label: copy.general, hint: copy.generalHint, href: (l) => `/${l}/settings/?view=general` },
  { id: "model", label: copy.model, hint: copy.modelHint, href: (l) => `/${l}/model/`, app: true },
  { id: "agents", label: copy.agents, hint: copy.agentsHint, href: (l) => `/${l}/agents/`, app: true },
  { id: "config", label: copy.configuration, hint: copy.configHint, href: (l) => `/${l}/config/`, app: true },
  { id: "health", label: copy.healthUpdates, hint: copy.healthHint, href: (l) => `/${l}/health/`, app: true },
  { id: "engine", label: copy.engine, hint: copy.engineHint, href: (l) => `/${l}/engine/`, app: true, engine: true },
  { id: "jobs", label: copy.jobs, hint: copy.jobsHint, href: (l) => `/${l}/jobs/`, app: true, engine: true },
]

export function settingsChildren(inApp: boolean, engine: boolean): SettingsChild[] {
  return SETTINGS_CHILDREN.filter((c) => (!c.app || inApp) && (!c.engine || engine))
}

export interface TreeInput {
  isAr: boolean
  inApp: boolean
  /** Whether the profile allows the engine. */
  engine: boolean
  stages: Stage[]
  steps: { stage: string; status: StepStatus }[]
  /** The web seats kun ships (Terminal's children: the Brainstorm seats); known only to the app. */
  seats?: { id: string; name: string }[]
}

/** The tree, in the order a person works: Sessions, Terminal (inside the app only; its children are the Brainstorm seats), Plugins (plugins and apps), Root, Registry, Setup, Settings. Setup's children are the readiness stages Plugins does not own, each with its `done/total`. */
export function buildTree({ isAr, inApp, engine, stages, steps, seats = [] }: TreeInput): NavNode[] {
  const counts = stageCounts(steps)
  return [
    // The work area the mega menu opens on: the banner, workflows and the upcoming issues.
    { id: "issues", label: copy.issues, href: (l) => `/${l}/issues/` },
    { id: "sessions", label: copy.sessions, href: (l) => `/${l}/sessions/` },
    // A pty and the seats' native webviews need the app: the entry exists only inside it. Its children are
    // the Brainstorm seats, listed on the Terminal page beside the code agents.
    ...(inApp
      ? [
          {
            id: "terminal",
            label: copy.terminal,
            href: (l: string) => `/${l}/terminal/`,
            children: seats.map((c) => ({ id: c.id, label: c.name, href: (l: string) => `/${l}/brainstorm/?item=${encodeURIComponent(c.id)}` })),
          },
        ]
      : []),
    {
      id: "plugins",
      label: copy.plugins,
      href: (l) => `/${l}/plugins/`,
      // Plugins first, then the apps (the readiness steps the catalog lists as programs).
      children: [...CONNECTORS.map((c) => ({ id: c.id, name: c.name })), ...APPS.map((a) => ({ id: a.id, name: a.name }))].map((c) => ({
        id: c.id,
        label: c.name,
        href: (l: string) => `/${l}/plugins/?item=${encodeURIComponent(c.id)}`,
      })),
    },
    {
      id: "root",
      label: copy.root,
      href: (l) => `/${l}/root/`,
      children: [
        { id: ".claude", label: ".claude", href: (l: string) => `/${l}/root/?dir=.claude` },
        // The repos stage lives in Root now: a Finder over the cloned repositories.
        { id: "repos", label: copy.repos, href: (l: string) => `/${l}/root/?dir=repos` },
      ],
    },
    // Its children are the machines on the network, known only to the page: the one open on the
    // address is added by the sidebar (like an open Setup stage the catalog does not list).
    { id: "registry", label: copy.registry, href: (l) => `/${l}/registry/`, children: [] },
    // Support lives behind the gear in the chat box (the Support department), not in the sidebar.
    // Settings holds Setup: its own pages, then the readiness stages Plugins does not own.
    {
      id: "settings",
      label: copy.settings,
      href: (l) => `/${l}/settings/`,
      children: [
        ...settingsChildren(inApp, engine).map((c) => ({ id: c.id, label: c.label, href: c.href })),
        ...stages
          .filter((s) => !APP_STAGES.includes(s.id))
          .map((s) => ({
            id: `${STAGE}${s.id}`,
            label: (s.title && (isAr ? s.title.ar : s.title.en)) || s.id,
            href: (l: string) => `/${l}/setup/?stage=${encodeURIComponent(s.id)}`,
            hint: counts[s.id] ? `${counts[s.id].done}/${counts[s.id].total}` : undefined,
          })),
      ],
    },
  ]
}
