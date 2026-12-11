// turn — "Your turn": the few things only this person can unblock now, merged across departments. Pure (node --test src/components/turn/pure.test.ts).
import type { Task } from "../tasks/types.ts"
import type { GateView } from "../setup/types.ts"
import type { Case } from "../support/types.ts"
import type { SalesState } from "../sales/types.ts"
import type { UpdateInfo } from "../health/types.ts"
import type { CardHealth } from "../setup/types.ts"
import type { DoAction } from "../chat/types.ts"
import { newcomerRows } from "../chat/do-pure.ts"
import { atRiskCases, slaClock, slaOf, waitingCases } from "../support/pure.ts"

export type TurnKind = "setup" | "support" | "sales" | "issue" | "name" | "update" | "link" | "do"

export interface TurnItem {
  id: string
  kind: TurnKind
  /** The department to switch to; "" means the item leads to Settings instead. */
  dept: string
  title: string
  why: string
  /** 0 is most urgent; the card colours by it (<= 1 bad, 2 at risk, else quiet). */
  rank: number
  due: string | null
  /** What the composer is filled with; empty for the name, link and update items. */
  prompt: string
  /** Update items only: true when the new version is installed and a restart finishes it. */
  restart?: boolean
  /** `do` items only (a newcomer's setup rows): what a tap runs. */
  action?: DoAction
}

export interface TurnInput {
  isAr: boolean
  now: number
  login: string | null
  name: string | null
  /** The profile's authorised department names. */
  depts: string[]
  gate: GateView | null
  cases: Case[] | null
  sales: SalesState | null
  view: { mine: Task[]; board: Task[] } | null
  /** A newer app version (staged = already installed, a restart finishes it); null when current or unknown. */
  update: UpdateInfo | null
  /** Whether this machine holds a kun token; false means it is not on the team's network. Null while unknown. */
  linked: boolean | null
  /** The readiness cards (red, orange, green); null while unknown. With `department`, they say whether this person is a newcomer. */
  cards?: CardHealth[] | null
  /** The profile's default department ("" = none yet); null while unknown. */
  department?: string | null
}

export const MAX_ITEMS = 3

const time = (iso: string | null): number => {
  const n = iso ? Date.parse(iso) : Number.NaN
  return Number.isNaN(n) ? Number.POSITIVE_INFINITY : n
}

/** Good morning / afternoon / evening (Arabic has two), then the first name, then how many wait. */
export function greetingFor(isAr: boolean, now: number, who: string | null, count: number): string {
  const h = new Date(now).getHours()
  const hello = isAr ? (h < 12 ? "صباح الخير" : "مساء الخير") : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
  const first = who?.trim().split(/\s+/)[0] ?? ""
  const base = first ? (isAr ? `${hello}، ${first}` : `${hello}, ${first}`) : hello
  return count > 0 ? `${base} — ${isAr ? `${count} لك` : `${count} for you`}` : base
}

export function buildTurn(i: TurnInput): { greeting: string; items: TurnItem[]; more: number } {
  const w = (en: string, ar: string) => (i.isAr ? ar : en)
  const has = (d: string) => i.depts.includes(d)
  const all: TurnItem[] = []

  // A newcomer (a red or orange card, or no department yet) sees the setup rows instead of the usual three.
  if (i.department != null && (i.cards != null || i.department.trim() === "")) {
    const rows = newcomerRows(
      { cards: (i.cards ?? []).map((c) => ({ level: c.level, missing: c.missing.length })), department: i.department, updateAvailable: !!i.update },
      i.isAr,
    )
    if (rows.length > 0)
      return {
        greeting: greetingFor(i.isAr, i.now, i.name, 0),
        items: rows.map((r, n) => ({ id: r.id, kind: "do" as const, dept: "", title: r.title, why: r.why, rank: n, due: null, prompt: "", action: r.action })),
        more: 0,
      }
  }

  if (i.gate && (i.gate.level === "red" || i.gate.level === "orange")) {
    const n = i.gate.failing.length
    all.push({
      id: "setup",
      kind: "setup",
      dept: i.depts[0] ?? "",
      title: i.gate.level === "red" ? w("Your computer is not ready to contribute", "جهازك ليس جاهزاً للمساهمة بعد") : w("A few extras are missing", "بعض الإضافات ناقصة"),
      why: w(`${n} setup step${n === 1 ? "" : "s"} need you`, `${n} من خطوات الإعداد تحتاجك`),
      rank: i.gate.level === "red" ? 0 : 5,
      due: null,
      prompt: "Help me finish my machine setup: check what is failing and walk me through fixing it.",
    })
  }

  // Not on the team's network: no heartbeat, no tasks, no Sales from kun. Fixing it is one click (registration via gh).
  if (i.linked === false)
    all.push({
      id: "link",
      kind: "link",
      dept: "",
      title: w("Connect Kun to the team", "اربط كن بالفريق"),
      why: w("your computer is not on the team's network yet", "جهازك ليس على شبكة الفريق بعد"),
      rank: 0,
      due: null,
      prompt: "",
    })

  // Old builds miss every fix; an update leads unless something is on fire.
  if (i.update)
    all.push({
      id: `update:${i.update.version}`,
      kind: "update",
      dept: "",
      title: i.update.staged
        ? w(`Restart to finish Kun ${i.update.version}`, `أعد التشغيل لإكمال كن ${i.update.version}`)
        : w(`Install Kun ${i.update.version}`, `ثبّت كن ${i.update.version}`),
      why: w(`you have ${i.update.current}`, `لديك ${i.update.current}`),
      rank: 2,
      due: null,
      prompt: "",
      restart: i.update.staged,
    })

  if (i.name !== null && i.name.trim() === "")
    all.push({ id: "name", kind: "name", dept: "", title: w("Tell Kun your name", "عرّف كن باسمك"), why: "", rank: 6, due: null, prompt: "" })

  if (has("support") && i.cases)
    // Waiting on a person, plus any open case at or past its deadline (an overdue case needs someone even mid-agent).
    for (const c of [...waitingCases(i.cases), ...atRiskCases(i.cases, i.now).filter((x) => x.waitingOn !== "human")]) {
      const sla = slaOf(c, i.now)
      all.push({
        id: `support:${c.id}`,
        kind: "support",
        dept: "support",
        title: c.title,
        why: [c.school, slaClock(sla, i.isAr)].filter(Boolean).join(" · "),
        rank: sla.overdue ? 1 : sla.atRisk ? 2 : 4,
        due: c.slaDueAt,
        prompt: `Prepare my reply to support case ${c.id} from ${c.school}: read the case, the diagnosis and the draft, and tell me what to send.`,
      })
    }

  if (has("sales") && i.sales) {
    for (const wave of i.sales.waves.filter((x) => x.approved == null))
      all.push({
        id: `sales:wave:${wave.wave}`,
        kind: "sales",
        dept: "sales",
        title: w(`Approve wave ${wave.wave} (${wave.size} schools)`, `اعتمد الموجة ${wave.wave} (${wave.size} مدرسة)`),
        why: w("waiting for your approval", "بانتظار اعتمادك"),
        rank: 3,
        due: null,
        prompt: `Review sales wave ${wave.wave} (${wave.size} schools): show me the variants and the schools, and tell me whether to approve it.`,
      })
    // Every row of today.json is a touch still to do (the file carries no done flag).
    const n = i.sales.today.rows.length
    if (n > 0)
      all.push({
        id: "sales:today",
        kind: "sales",
        dept: "sales",
        title: w(`${n} touch${n === 1 ? "" : "es"} due today`, `${n} من المتابعات اليوم`),
        why: "",
        rank: 4,
        due: null,
        prompt: "Walk me through today's sales touches, most important first.",
      })
  }

  // Every issue I hold or that is assigned to me, each once; not the queue's first six (the queue caps for cards).
  const seen = new Set<string>()
  const issues = i.view && i.login ? [...i.view.mine, ...i.view.board].filter((t) => !seen.has(t.id) && !!seen.add(t.id)) : []
  if (i.login)
    for (const t of issues) {
      const held = t.holder === i.login
      if (!held && t.assignee !== i.login) continue
      if (!has(t.department)) continue
      all.push({
        id: `issue:${t.id}`,
        kind: "issue",
        dept: t.department,
        title: `#${t.number} ${t.title}`,
        why: held ? w("you hold it", "بحوزتك") : w("assigned to you", "مُسندة إليك"),
        rank: held ? 4 : 3,
        due: t.kun.due ?? null,
        prompt: `Continue issue ${t.id}: read it and tell me the next step.`,
      })
    }

  all.sort((a, b) => a.rank - b.rank || time(a.due) - time(b.due) || a.id.localeCompare(b.id))
  const items = all.slice(0, MAX_ITEMS)
  return { greeting: greetingFor(i.isAr, i.now, i.name?.trim() ? i.name : i.login, all.length), items, more: all.length - items.length }
}
