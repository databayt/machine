// chat — the controls beside the words, as the gate reads them (gate/signals.rs): the selects, the panel, where the words came from, the
// agent. One builder for every way in, so the same choices make the same request whether it is typed, spoken or tapped.
// Pure: no React, no IPC (node --test src/components/chat/request-pure.test.ts).
import type { Composed } from "../gear/compose.ts"
import type { Focus } from "./focus.ts"

/** Where the words came from, besides the keyboard and the microphone (those are the gate's `source`). */
export type RequestOrigin = "option" | "chip" | "panel" | "command" | "handoff"

export interface RequestSignals {
  sub: string | null
  block: string | null
  blockPath: string | null
  issue: string | null
  panel: { key: string; value: string }[]
  panelLine: string | null
  origin: RequestOrigin | null
  agent: string | null
  model: string | null
  effort: string | null
  mode: string | null
}

export interface RequestIn {
  focus: Pick<Focus, "sub" | "block" | "blockPath" | "issue">
  /** What the panel composed; a composed formula carries its own choices, so they are not said twice. */
  panel: Pick<Composed, "formula" | "picks" | "sentence"> | null
  isAr: boolean
  origin?: RequestOrigin | null
  agent?: string | null
  model?: string | null
  effort?: string | null
  mode?: string | null
}

const some = (s: string | null | undefined): string | null => s?.trim() || null

export function requestSignals(i: RequestIn): RequestSignals {
  const loose = i.panel && !i.panel.formula ? i.panel : null
  const panel = Object.entries(loose?.picks ?? {})
    .filter(([, value]) => value.trim())
    .map(([key, value]) => ({ key, value }))
  const block = some(i.focus.block)
  return {
    sub: some(i.focus.sub),
    block,
    blockPath: block ? some(i.focus.blockPath) : null,
    issue: some(i.focus.issue),
    panel,
    panelLine: loose && panel.length ? some(i.isAr ? loose.sentence.ar : loose.sentence.en) : null,
    origin: i.origin ?? null,
    agent: some(i.agent),
    model: some(i.model),
    effort: some(i.effort),
    mode: some(i.mode),
  }
}
