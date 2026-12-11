// chat — the action rows a setup reply offers. Pure: no React, no IPC (node --test src/components/chat/do-pure.test.ts).
// Rust (`do_markers`) checks the markers against the allowlist; this file words them, takes a half-written one out of a
// streaming reply, and builds the rows the empty home shows to a newcomer.
import type { DoAction } from "./types.ts"

/** What a reply's marker starts with. */
export const DO_OPEN = "[[do:"

/** A streaming reply without any marker that is finished or still being written (markers end a reply). */
export function stripDoMarkers(text: string): string {
  const at = text.indexOf(DO_OPEN)
  return at < 0 ? text : text.slice(0, at).trimEnd()
}

/** The route a settings page opens at: `settings` in `ar` is `/ar/settings/`. Only the allowlisted words reach here. */
export function doHref(lang: string, route: string): string {
  return `/${lang}/${route}/`
}

/** The stable key of an action: one row per action. */
export function doKey(a: DoAction): string {
  return a.kind === "fix" ? `fix:${a.id}` : a.kind === "open" ? `open:${a.route}` : a.kind
}

const ROUTE_NAMES: Record<string, { en: string; ar: string }> = {
  settings: { en: "Settings", ar: "الإعدادات" },
  setup: { en: "Setup", ar: "الإعداد" },
  health: { en: "Health", ar: "الصحة" },
  engine: { en: "Engine", ar: "المحرك" },
  agents: { en: "Agents", ar: "الوكلاء" },
  model: { en: "Model", ar: "النموذج" },
  accounts: { en: "Accounts", ar: "الحسابات" },
  install: { en: "Install", ar: "التثبيت" },
}

/** The words on a row. */
export function doLabel(a: DoAction, isAr: boolean): string {
  const w = (en: string, ar: string) => (isAr ? ar : en)
  switch (a.kind) {
    case "fix":
      return w(`Fix ${a.id}`, `أصلح ${a.id}`)
    case "run":
      return w("Finish setup", "أكمل الإعداد")
    case "heal":
      return w("Heal with the agent", "عالج بالوكيل")
    case "update-app":
      return w("Update the app", "حدّث التطبيق")
    case "update-engine":
      return w("Update the engine", "حدّث المحرك")
    case "doctor":
      return w("Check my machine", "افحص جهازي")
    case "open": {
      const r = ROUTE_NAMES[a.route]
      return w(`Open ${r?.en ?? a.route}`, `افتح ${r?.ar ?? a.route}`)
    }
  }
}

/** A newcomer's home rows, from the readiness cards and the department (the TS twin of Rust's `newcomer`). */
export interface NewcomerInput {
  /** Each card's level and the steps it waits on. */
  cards: { level: "green" | "orange" | "red" | "unknown"; missing: number }[]
  department: string
  /** A newer app version exists (from the cached check). */
  updateAvailable: boolean
}

/** True when some card is red or orange, or the profile has no department. */
export function newcomer(i: Pick<NewcomerInput, "cards" | "department">): boolean {
  return !i.department.trim() || i.cards.some((c) => c.level === "red" || c.level === "orange")
}

/** The rows replacing the home's three: finish setup (how many steps are left), pick a department, check for updates. */
export function newcomerRows(i: NewcomerInput, isAr: boolean): { id: string; action: DoAction; title: string; why: string }[] {
  if (!newcomer(i)) return []
  const w = (en: string, ar: string) => (isAr ? ar : en)
  const rows: { id: string; action: DoAction; title: string; why: string }[] = []
  const left = new Set<number>()
  let steps = 0
  i.cards.forEach((c, n) => {
    if (c.level === "red" || c.level === "orange") {
      left.add(n)
      steps += Math.max(1, c.missing)
    }
  })
  if (left.size > 0)
    rows.push({
      id: "do:run",
      action: { kind: "run" },
      title: w(`Finish setup (${steps} step${steps === 1 ? "" : "s"} left)`, `أكمل الإعداد (تبقى ${steps} ${steps === 1 ? "خطوة" : "خطوات"})`),
      why: w("Kun fixes what it can and tells you what is left", "كن يصلح ما يستطيع ويخبرك بما تبقى"),
    })
  if (!i.department.trim())
    rows.push({
      id: "do:open:settings",
      action: { kind: "open", route: "settings" },
      title: w("Pick my department", "اختر قسمي"),
      why: w("Settings, General", "الإعدادات، عام"),
    })
  rows.push({
    id: "do:update-app",
    action: { kind: "update-app" },
    title: w("Check for updates", "تحقق من التحديثات"),
    why: i.updateAvailable ? w("a new version is ready", "يوجد إصدار جديد") : "",
  })
  return rows.slice(0, 3)
}
