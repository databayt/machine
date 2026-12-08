// gate — Prompt Intelligence: the structured task, the category library, assumptions and missing information.
// Pure: no React, no IPC (node --test src/components/gate/task.test.ts). Deterministic, like the rest of the gate.
import { HAND_PICKED, find, foldText, wordsOf } from "./pure.ts"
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

/**
 * The category the words name: the one with the most distinct triggers found; ties go to the longest trigger
 * (words, then characters), then the id. No hit gives the file's fallback (general), else null.
 */
export function classify(text: string, file: CategoryFile): GateCategory | null {
  const { toks, bares } = foldText(text)
  let best: { c: GateCategory; n: number; words: number; chars: number } | null = null
  for (const c of file.categories) {
    if (c.id === file.fallback) continue
    const seen = new Set<string>()
    let words = 0
    let chars = 0
    for (const term of [...c.triggers.en, ...c.triggers.ar]) {
      const w = wordsOf(term)
      const key = w.join(" ")
      if (!key || seen.has(key) || !find(toks, bares, w).length) continue
      seen.add(key)
      if (w.length > words || (w.length === words && key.length > chars)) {
        words = w.length
        chars = key.length
      }
    }
    if (!seen.size) continue
    const cand = { c, n: seen.size, words, chars }
    if (
      !best ||
      cand.n > best.n ||
      (cand.n === best.n && (cand.words > best.words || (cand.words === best.words && (cand.chars > best.chars || (cand.chars === best.chars && c.id < best.c.id)))))
    )
      best = cand
  }
  if (best) return best.c
  return file.categories.find((c) => c.id === file.fallback) ?? null
}

/**
 * The `requires` ids an attached file, folder, link or repo genuinely satisfies: it IS the thing to work on.
 * `where` (implementation: a file or page), `target` (review: a file, diff or PR), `data` (analysis: the data).
 * Never `symptom`, `audience`, `trigger` or `recipient`: a file does not say who it is for or when it runs.
 */
export const ATTACHMENT_SATISFIES: ReadonlySet<string> = new Set(["where", "target", "data"])

/** What the category needs and the text (or the selected repo, or an attachment) does not give. Labels in English: prompts are English. */
export function missingInfo(text: string, cat: GateCategory | null | undefined, ctx: { repo: string | null; attachments?: boolean }): { id: string; label: string }[] {
  if (!cat) return []
  const { toks, bares } = foldText(text)
  const out: { id: string; label: string }[] = []
  for (const r of cat.requires ?? []) {
    if (r.context === "repo" && ctx.repo) continue
    if (ctx.attachments && ATTACHMENT_SATISFIES.has(r.id)) continue
    const terms = [...(r.any?.en ?? []), ...(r.any?.ar ?? [])]
    if (terms.some((t) => find(toks, bares, wordsOf(t)).length)) continue
    out.push({ id: r.id, label: r.label.en })
  }
  return out
}

/** The structured task of one send, from the gate's result. */
export function buildTask(g: Gate, o: { id: string; refined: string | null; categories: CategoryFile; selectedDept: string; attachments?: string[]; /** Who rewrote the text: the Sonnet refine (default) or the front layer's brief. */ rewrittenBy?: "refine" | "front" }): TaskSpec {
  const cat = classify(g.corrected, o.categories)
  const workRepo = g.workRepo ?? null
  const named = g.repoNamed ?? null
  const mismatch = !!(workRepo && named && named !== workRepo)
  const assumptions: string[] = []
  if (g.dept === null) assumptions.push(`${HAND_PICKED}${g.usedDept}, the one picked by hand, because the words did not decide`)
  if (!workRepo && !named) assumptions.push("No repository is selected")
  if (mismatch) assumptions.push(`The text mentions ${named}, but the working repository is ${workRepo}`)
  const brief = o.rewrittenBy === "front"
  if (o.refined) assumptions.push(brief ? "The request was rewritten into a brief by the front layer before it was sent" : "The request was rewritten by refine before it was sent")
  const sources: TaskSource[] = [{ kind: g.source, authority: "explicit" }]
  sources.push({ kind: "department", value: g.usedDept, authority: g.dept === null ? "selected" : "inferred" })
  if (workRepo) sources.push({ kind: "repo", value: workRepo, authority: "selected" })
  if (named) sources.push({ kind: "repo-mention", value: named, authority: "inferred" })
  if (g.formula) sources.push({ kind: "formula", value: g.formula, authority: "inferred" })
  if (o.refined) sources.push({ kind: brief ? "brief" : "refine", authority: "inferred" })
  for (const title of o.attachments ?? []) sources.push({ kind: "attachment", value: title, authority: "provided" })
  return {
    version: 1,
    id: o.id,
    original: g.raw,
    corrected: g.corrected,
    refined: o.refined,
    sources,
    department: { id: g.usedDept, sub: g.sub, by: g.dept === null ? "selected" : "words" },
    repo: { working: workRepo, named, mismatch },
    category: cat ? { id: cat.id, version: cat.version } : null,
    formula: { id: g.formula, by: g.formula ? "department" : "pack" },
    assumptions,
    missing: missingInfo(g.corrected, cat, { repo: workRepo ?? named, attachments: !!o.attachments?.length }),
    act: g.act,
  }
}
