// notifications — the feed, built from what the app already knows. Pure (node --test src/components/notifications/pure.test.ts).
import type { HealthReport, MachineMessage } from "../network/types.ts"
import type { GateView } from "../setup/types.ts"
import type { UpdateTrouble } from "../health/state-pure.ts"

export type Tone = "info" | "warn" | "bad"

export interface Note {
  id: string
  /** What it is about: a message from someone, the setup doctor, the machine's health, an update, a pool job. */
  kind: "message" | "setup" | "health" | "update" | "job"
  title: string
  detail: string
  /** In-app path (without the language), or null. */
  href: string | null
  /** ISO time, when the source has one. */
  at: string | null
  unread: boolean
  tone: Tone
}

export interface FeedInput {
  isAr: boolean
  messages: MachineMessage[]
  gate: GateView | null
  health: HealthReport | null
  /** An update that failed, or that something left open holds off; null while updates work (they need nobody). */
  trouble: UpdateTrouble | null
  /** My pool jobs. */
  jobs: { id: string; kind: string; status: string; finishedAt: string | null }[]
}

const KIND_WORD = {
  note: { en: "Note", ar: "ملاحظة" },
  job: { en: "Job", ar: "مهمة" },
  nudge: { en: "Nudge", ar: "تذكير" },
  request: { en: "Request", ar: "طلب" },
} as const

/** The feed, newest first; what needs you (setup, health) leads, then an update in trouble, then messages and jobs by time. */
export function buildFeed({ isAr, messages, gate, health, trouble, jobs }: FeedInput): Note[] {
  const w = (en: string, ar: string) => (isAr ? ar : en)
  const top: Note[] = []
  if (gate && (gate.level === "red" || gate.level === "orange")) {
    const n = gate.failing.length
    top.push({
      id: "setup",
      kind: "setup",
      title: gate.level === "red" ? w("Your computer is not ready to contribute", "جهازك ليس جاهزاً للمساهمة بعد") : w("A few extras are missing", "بعض الإضافات ناقصة"),
      detail: w(`${n} setup step${n === 1 ? "" : "s"} need you`, `${n} من خطوات الإعداد تحتاجك`),
      href: "/settings/",
      at: null,
      unread: true,
      tone: gate.level === "red" ? "bad" : "warn",
    })
  }
  for (const h of health?.items ?? [])
    if (!h.ok && !h.healed)
      top.push({
        id: `health:${h.key}`,
        kind: "health",
        title: w("Health check", "فحص الصحة") + `: ${h.key}`,
        detail: h.detail || "",
        href: "/health/",
        at: null,
        unread: true,
        tone: "warn",
      })
  if (trouble)
    top.push({
      id: `update:${trouble.version}`,
      kind: "update",
      title: trouble.why === "failed"
          ? w(`Kun could not update itself to ${trouble.version}`, `تعذّر على كن تحديث نفسه إلى ${trouble.version}`)
          : w(`Kun ${trouble.version} has waited two days`, `كن ${trouble.version} ينتظر منذ يومين`),
      detail: trouble.why === "failed"
          ? w("It tries again by itself. Health shows the reason.", "سيحاول مجددًا وحده. السبب في صفحة الصحة.")
          : w("An open terminal or unsent text holds it. Close it, or quit Kun and open it again.", "تؤخّره طرفية مفتوحة أو نص لم يُرسل. أغلقه، أو أغلق كن وافتحه من جديد."),
      href: "/health/",
      at: null,
      unread: true,
      tone: "warn",
    })
  const timed: Note[] = []
  for (const m of messages)
    timed.push({
      id: `message:${m.id}`,
      kind: "message",
      title: `${isAr ? KIND_WORD[m.kind].ar : KIND_WORD[m.kind].en} · @${m.from}`,
      detail: m.body.text,
      href: null,
      at: m.createdAt,
      unread: m.readAt === null,
      tone: "info",
    })
  for (const j of jobs)
    if (j.status === "done" || j.status === "failed")
      timed.push({
        id: `job:${j.id}`,
        kind: "job",
        title: j.status === "done" ? w(`Pool job finished: ${j.kind}`, `انتهت مهمة المجمّع: ${j.kind}`) : w(`Pool job failed: ${j.kind}`, `فشلت مهمة المجمّع: ${j.kind}`),
        detail: "",
        href: "/registry/",
        at: j.finishedAt,
        unread: false,
        tone: j.status === "done" ? "info" : "bad",
      })
  timed.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
  return [...top, ...timed]
}
