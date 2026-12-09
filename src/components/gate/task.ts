// gate — Prompt Intelligence on the page: the category library as the page holds it (Rust settles the task: gate/settle.rs).
// Reading a text into a task (classify, missingInfo, buildTask) is Rust's: intent/read.rs. Pure: no React, no IPC
// (node --test src/components/gate/task.test.ts).
import type { CategoryFile, GateCategory, GateRequire } from "./types.ts"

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
