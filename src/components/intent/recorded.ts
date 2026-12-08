// intent — what the page's reader answered, recorded, for the tests of what comes after it (enhance, the front stage, the docs).
// The reader (runGate, buildTask) moved to Rust (intent/read.rs); these answers were recorded from the page's own at the commit
// before it left, in recorded.fixture.json, and Rust's parity test (parity.fixture.json) keeps the two equal. Test code only:
// it reads a file, so the page never imports it. A call that was not recorded throws: there is no reader here to ask.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

import type { SkillItem } from "../chat/keywords.ts"
import type { CategoryFile, Gate, GatePack, GateSource, TaskSpec, Vocab } from "../gate/types.ts"

export interface RecordedGateInput {
  raw: string
  source: GateSource
  selectedDept: string
  packs: GatePack[]
  vocab: Vocab
  catalog: SkillItem[]
  hidden?: readonly string[]
  repo?: string | null
}

export interface RecordedTaskOptions {
  id: string
  refined: string | null
  categories: CategoryFile
  selectedDept: string
  attachments?: string[]
  rewrittenBy?: "refine" | "front"
}

const sig = (v: unknown): string => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 14)

export const gateSig = (i: RecordedGateInput): string =>
  sig({ raw: i.raw, source: i.source, selectedDept: i.selectedDept, repo: i.repo ?? null, hidden: i.hidden ?? [], packs: i.packs, vocab: i.vocab, catalog: i.catalog })

export const taskSig = (g: Gate, o: RecordedTaskOptions): string => sig({ g, o })

interface Recorded {
  gates: Record<string, Gate>
  tasks: Record<string, TaskSpec>
}

let file: Recorded | null = null
const recorded = (): Recorded => (file ??= JSON.parse(readFileSync(new URL("recorded.fixture.json", import.meta.url), "utf8")) as Recorded)

/** The gate the page's reader made of this input. */
export function runGate(i: RecordedGateInput): Gate {
  const g = recorded().gates[gateSig(i)]
  if (!g) throw new Error(`no recorded gate for ${JSON.stringify(i.raw)} (${i.selectedDept}, ${i.repo ?? "no repo"}): the reader is in Rust now`)
  return structuredClone(g)
}

/** The task the page's reader made of this gate. */
export function buildTask(g: Gate, o: RecordedTaskOptions): TaskSpec {
  const t = recorded().tasks[taskSig(g, o)]
  if (!t) throw new Error(`no recorded task for ${JSON.stringify(g.raw)} (${o.id}): the reader is in Rust now`)
  return structuredClone(t)
}
