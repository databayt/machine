// messages — what a message is about and whether it needs us (pure, no React, no Tauri): node --test src/components/messages/context.test.ts
// `classify` reads a row's subject, snippet, sender and mailbox and names its department, repo and the
// issues it mentions. `focusScore` ranks a conversation for the "Needs you" group: waiting on us, in the
// sprint, a known person, money. Every table below is short and meant to be edited.
import { MAILBOXES } from "./config.ts"
import type { Party } from "./types.ts"

/** The repos on the home menu: the only ones a message can belong to. Keep in step with chat/repo_menu.rs. */
export const MENU_REPOS = ["hogwarts", "mkan", "codebase", "kun", "machine", "marketing", "crm", "catalog", "sajiyah"] as const

/** The domains of our customers and partners → the repo they use. databayt.org is ours: it names no repo and is not "known". */
export const DOMAIN_REPOS: Record<string, string> = {
  "balqalam.com": "hogwarts",
  "mkan.sd": "mkan",
}
const SELF_DOMAINS = ["databayt.org", "sajiyah.com"]

/** A department's words, English (word-bounded regex source) and Arabic (plain substrings, alef-normalized). */
const DEPT_WORDS: { dept: string; en: string; ar: string[] }[] = [
  { dept: "sales", en: "invoice|payment|quote|quotation|pricing|price list|receipt|subscription", ar: ["فاتورة", "دفع", "عرض سعر", "سعر", "اشتراك", "إيصال"] },
  { dept: "support", en: "bug|error|crash|broken|not working|can'?t (?:log ?in|sign ?in)|cannot (?:log ?in|sign ?in)|problem|help", ar: ["مشكلة", "خطأ", "لا أستطيع الدخول", "لا يعمل", "مساعدة"] },
  { dept: "business", en: "contract|partnership|agreement|proposal", ar: ["عقد", "شراكة", "اتفاقية"] },
]
/** Money words: a chip, and a few points. */
const MONEY = { en: "invoice|payment|paid|refund|receipt|transfer|quote|quotation", ar: ["فاتورة", "دفع", "سداد", "تحويل", "مبلغ", "إيصال", "عرض سعر"] }

/** Arabic matching ignores the alef variants, hamza and diacritics. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
}

const words = (en: string) => new RegExp(`(?<![a-z])(?:${en})(?![a-z])`, "i")
const DEPT_RULES = DEPT_WORDS.map((d) => ({ dept: d.dept, en: words(d.en), ar: d.ar.map(norm) }))
const MONEY_RULE = { en: words(MONEY.en), ar: MONEY.ar.map(norm) }
const hit = (text: string, rule: { en: RegExp; ar: string[] }): boolean => rule.en.test(text) || rule.ar.some((w) => text.includes(w))

/** The part of a row the classifier reads. */
export interface Row {
  /** The mailbox the row sits in. */
  address: string
  from: Party
  to: Party[]
  subject: string
  snippet: string
  date: string | null
  /** The `\Answered` flag; absent on a build that does not carry it. */
  answered?: boolean
}

/** A conversation as the list holds it: newest first. */
export interface ThreadLike<R extends Row = Row> {
  items: R[]
  latest: R
}

/** A task worth noticing: in the current sprint, P0/P1, or held by the signed-in person. */
export interface HotTask {
  repo: string
  number: number
  priority: number | null
}

export interface Contact {
  org: string | null
}

export interface Ctx {
  /** The repos a row may belong to (the home menu). */
  repos: readonly string[]
  /** Known people by lower-case address. */
  contacts: ReadonlyMap<string, Contact>
  tasks: readonly HotTask[]
  /** Our own mailbox addresses: a message from one of them is outgoing. */
  own: readonly string[]
  now: number
}

export interface Class {
  dept: string | null
  repo: string | null
  /** `databayt/<repo>#<n>`, once each. */
  issues: string[]
}

export type Reason = "waiting" | "sprint" | "known" | "money"

export interface Focus {
  score: number
  reasons: Reason[]
  /** The sprint task the conversation mentions, `databayt/<repo>#<n>`. */
  issue?: string
}

const lower = (s: string) => s.trim().toLowerCase()
const domainOf = (addr: string) => lower(addr).split("@")[1] ?? ""
const localOf = (addr: string) => lower(addr).split("@")[0] ?? ""
const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/** The answered flag, read defensively: rust adds it to the summary. */
export const answeredOf = (m: object): boolean => (m as { answered?: boolean }).answered === true

/** The repo a customer's domain stands for. */
function repoOfDomain(host: string): string | null {
  for (const [domain, repo] of Object.entries(DOMAIN_REPOS)) if (onDomain(host, domain)) return repo
  return null
}

/** True for a GitHub notification (sender or `[org/repo]` subject). */
export function isGithub(row: Pick<Row, "from" | "subject">): boolean {
  return domainOf(row.from.addr) === "github.com" || /^\s*(?:re:\s*)?\[[\w.-]+\/[\w.-]+\]/i.test(row.subject)
}

/** A bulk sender: no-reply addresses, or an unsubscribe link in the snippet. GitHub's own notices are not bulk. */
export function isNewsletter(row: Pick<Row, "from" | "subject" | "snippet">): boolean {
  if (isGithub(row)) return false
  return /^(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|newsletter|mailer-daemon)/.test(localOf(row.from.addr)) || /unsubscribe|إلغاء الاشتراك/i.test(row.snippet)
}

/** Which department and repo a message is about, and which issues it names. */
export function classify(row: Row, ctx: Pick<Ctx, "repos" | "contacts">): Class {
  const onMenu = (r: string | null | undefined): string | null => (r && ctx.repos.includes(r.toLowerCase()) ? r.toLowerCase() : null)
  const subject = row.subject
  const text = `${subject} ${row.snippet}`
  const github = isGithub(row)

  // Repo: the GitHub subject, then a ref in the text, then the customer's domain, then the repo's name in the subject, then the sender's organisation.
  const ghRepo = onMenu(subject.match(/\[[\w.-]+\/([\w.-]+)\]/)?.[1])
  const issues: string[] = []
  const add = (repo: string, n: string) => {
    const ref = `databayt/${repo}#${n}`
    if (!issues.includes(ref)) issues.push(ref)
  }
  let refRepo: string | null = null
  for (const m of text.matchAll(/(?<![\w/])(?:databayt\/)?([a-z][\w.-]*)#(\d+)/gi)) {
    const r = onMenu(m[1])
    if (r) {
      refRepo ??= r
      add(r, m[2])
    }
  }
  if (ghRepo) for (const m of subject.matchAll(/#(\d+)/g)) add(ghRepo, m[1])

  const hosts = [domainOf(row.from.addr), ...[...text.matchAll(/(?:https?:\/\/|@|\b)((?:[a-z0-9-]+\.)+(?:com|sd|org))\b/gi)].map((m) => lower(m[1]))]
  const byDomain = hosts.map(repoOfDomain).find((r): r is string => !!r) ?? null
  const byName = onMenu(subject.match(new RegExp(`(?<![\\w-])(${ctx.repos.map((r) => r.replace(/[^\w-]/g, "")).filter(Boolean).join("|")})(?![\\w-])`, "i"))?.[1])
  const org = ctx.contacts.get(lower(row.from.addr))?.org ?? null
  const byOrg = org ? (repoOfDomain(lower(org)) ?? onMenu(lower(org))) : null
  const repo = ghRepo ?? refRepo ?? byDomain ?? byName ?? onMenu(byOrg)

  // Department: GitHub is tech; sales@ is sales; hi@ names none, so the words decide.
  const box = MAILBOXES.find((m) => m.address === lower(row.address))
  const norms = norm(text)
  const dept = github ? "tech" : box?.role === "sales" ? "sales" : (DEPT_RULES.find((d) => hit(norms, d))?.dept ?? null)

  return { dept, repo, issues }
}

/** The class of a conversation: the first department, repo and issues any of its messages name. */
export function classifyThread(th: ThreadLike, ctx: Pick<Ctx, "repos" | "contacts">): Class {
  const all = th.items.map((r) => classify(r, ctx))
  return { dept: all.find((c) => c.dept)?.dept ?? null, repo: all.find((c) => c.repo)?.repo ?? null, issues: [...new Set(all.flatMap((c) => c.issues))] }
}

/** Is the sender one of our own mailboxes? */
const isOwn = (row: Row, ctx: Pick<Ctx, "own">) => ctx.own.some((a) => lower(a) === lower(row.from.addr))

/** The sprint tasks from a task board: in the sprint, P0/P1, or mine. */
export function hotTasks(view: { sprint: object | null; board: HotTaskSource[]; mine: HotTaskSource[] } | null | undefined): HotTask[] {
  if (!view) return []
  const out = new Map<string, HotTask>()
  const keep = (t: HotTaskSource) => out.set(`${t.repo}#${t.number}`, { repo: t.repo, number: t.number, priority: t.priority })
  for (const t of view.board) if ((view.sprint && t.sprint) || (t.priority !== null && t.priority <= 1)) keep(t)
  for (const t of view.mine) keep(t)
  return [...out.values()]
}
export interface HotTaskSource {
  repo: string
  number: number
  priority: number | null
  sprint: string | null
}

const DAY = 24 * 60 * 60 * 1000

/**
 * How much a conversation needs us. Zero unless the latest message is incoming and not answered; then
 * points for the sprint issue it names (most), a known sender, money words and age past 24 hours.
 * Newsletters never score.
 */
export function focusScore(th: ThreadLike, ctx: Ctx): Focus {
  const none: Focus = { score: 0, reasons: [] }
  const m = th.latest
  if (isOwn(m, ctx) || answeredOf(m) || isNewsletter(m)) return none

  const reasons: Reason[] = ["waiting"]
  let score = 10
  const when = m.date ? Date.parse(m.date) : Number.NaN
  if (!Number.isNaN(when) && ctx.now - when > DAY) score += 2

  const cls = classifyThread(th, ctx)
  const task = cls.issues.map((ref) => ctx.tasks.find((t) => `databayt/${t.repo}#${t.number}` === ref)).find((t) => !!t)
  if (task) {
    reasons.push("sprint")
    score += 30 + (task.priority === 0 ? 5 : 0)
  }

  const host = domainOf(m.from.addr)
  const known = ctx.contacts.has(lower(m.from.addr)) || (!!repoOfDomain(host) && !SELF_DOMAINS.some((d) => onDomain(host, d)))
  if (known) {
    reasons.push("known")
    score += 6
  }
  if (hit(norm(`${m.subject} ${m.snippet}`), MONEY_RULE)) {
    reasons.push("money")
    score += 5
  }
  return { score, reasons, issue: task ? `databayt/${task.repo}#${task.number}` : undefined }
}

/** The "Needs you" group: conversations waiting on us with at least one more signal, best first, at most `max`. */
export function needsYou<T extends ThreadLike>(threads: T[], ctx: Ctx, max = 5): { thread: T; focus: Focus }[] {
  return threads
    .map((thread) => ({ thread, focus: focusScore(thread, ctx) }))
    .filter((x) => x.focus.reasons.length >= 2)
    .sort((a, b) => b.focus.score - a.focus.score)
    .slice(0, max)
}
