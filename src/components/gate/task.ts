// gate — Prompt Intelligence on the page: the category library as the page holds it, and the task as the page settles it.
// Reading a text into a task (classify, missingInfo, buildTask) is Rust's: intent/read.rs. Pure: no React, no IPC
// (node --test src/components/gate/task.test.ts).
import { HAND_PICKED } from "./pure.ts"
import type { CategoryFile, Gate, GateCategory, GateRequire, TaskSource, TaskSpec } from "./types.ts"

export const EMPTY_CATEGORIES: CategoryFile = { version: 1, fallback: null, categories: [] }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

function saneRequire(r: unknown): GateRequire | null {
  const o = r as Partial<GateRequire> | null
  if (!o || typeof o !== "object" || typeof o.id !== "string" || !o.id) return null
  const label = o.label as { en?: unknown; ar?: unknown } | undefined
  return {
    id: o.id,
    label: { en: typeof label?.en === "string" ? label.en : o.id, ...(typeof label?.ar === "string" ? { ar: label.ar } : {}) },
    ...(o.any && typeof o.any === "object" ? { any: { en: strings(o.any.en), ar: strings(o.any.ar) } } : {}),
    ...(o.context === "repo" ? { context: "repo" as const } : {}),
  }
}

/** The category file with every part present, whatever it held. Entries without an id are dropped. */
export function saneCategories(raw: unknown): CategoryFile {
  const f = raw as Partial<CategoryFile> | null | undefined
  const list = Array.isArray(f?.categories) ? (f!.categories as unknown[]) : []
  const categories: GateCategory[] = []
  for (const c of list) {
    const o = c as Partial<GateCategory> | null
    if (!o || typeof o !== "object" || typeof o.id !== "string" || !o.id) continue
    categories.push({
      id: o.id,
      version: typeof o.version === "number" ? o.version : 1,
      ...(o.name && typeof o.name === "object" ? { name: o.name } : {}),
      triggers: { en: strings(o.triggers?.en), ar: strings(o.triggers?.ar) },
      requires: (Array.isArray(o.requires) ? o.requires : []).map(saneRequire).filter((r): r is GateRequire => !!r),
      deliverable: strings(o.deliverable),
      acceptance: strings(o.acceptance),
    })
  }
  return { version: 1, fallback: typeof f?.fallback === "string" && f.fallback ? f.fallback : null, categories }
}

/** The category the task names, as the page holds it (its deliverable and acceptance lines): what Rust's classify answered. */
export const categoryOf = (task: Pick<TaskSpec, "category">, file: CategoryFile): GateCategory | null =>
  (task.category && file.categories.find((c) => c.id === task.category!.id)) || null

/**
 * The task of a gate that was changed after it was read: the department the front layer placed, the text `prepare` keeps
 * as the person's words (references block and all), the department of a reply. Rust read the text with the department it
 * was given; this puts the gate's own department, original and corrected text on the task the way `buildTask` did, so the
 * ledger and the prompt say what they always said. Everything else on the task stands.
 */
export function settleTask(task: TaskSpec, g: Pick<Gate, "raw" | "corrected" | "dept" | "usedDept">): TaskSpec {
  const handPicked = `${HAND_PICKED}${g.usedDept}, the one picked by hand, because the words did not decide`
  const rest = task.assumptions.filter((a) => !a.startsWith(HAND_PICKED))
  const sources: TaskSource[] = task.sources.map((s) =>
    s.kind === "department" ? { kind: "department", value: g.usedDept, authority: g.dept === null ? "selected" : "inferred" } : s,
  )
  return {
    ...task,
    original: g.raw,
    corrected: g.corrected,
    sources,
    department: { id: g.usedDept, sub: task.department.sub, by: g.dept === null ? "selected" : "words" },
    assumptions: g.dept === null ? [handPicked, ...rest] : rest,
  }
}
