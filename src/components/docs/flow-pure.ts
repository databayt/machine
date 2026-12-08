// docs/flow-pure — where the cards of a flowchart go, with no DOM. The main path always reads from the top down. When a column is full the
// line goes back up and the next column starts at the top again. At a question the path follows the answer that goes on; every other
// answer stands beside the question, and one that rejoins meets the path again before its next card. Tested in flow-pure.test.ts.
import type { FlowStep, Phase, Text } from "./config.ts"

export interface Node {
  id: string
  step: FlowStep
}
/** One card of the main path, and the answers that stand beside it. */
export interface Row {
  node: Node
  sides: Layout[]
}
/**
 * `path`: the next card in the same leg. `turn`: the first card of the next leg, by the line that goes back up. `side`: an answer
 * beside its question. `join`: a side answer that meets the path again just before `to`.
 */
export interface Edge {
  kind: "path" | "turn" | "side" | "join"
  from: string
  to: string
  label?: Text
}
export interface Layout {
  /** The columns, each from the top down. */
  legs: Row[][]
  /** The name over a column, by its place, where a part of a long chart begins. */
  heads?: Record<number, Text>
  edges: Edge[]
  entry: string
  /** The cards the path goes on from. */
  exits: string[]
}

const ends = (s: FlowStep) => s.kind === "end" || s.kind === "fail"

/** Whether a sequence goes on to what follows it: it does not end, or one answer of its last question does not. */
const open = (steps: FlowStep[]): boolean => {
  const last = steps.at(-1)
  return !!last && (last.branches?.length ? last.branches.some((b) => open(b.steps)) : !ends(last))
}

/** The most cards a leg stacks. */
const MOST = 4

/** How many cards a row stacks: its own, or its side answers when they are more. */
export const weight = (r: Row): number => Math.max(1, r.sides.reduce((n, s) => n + s.legs[0].reduce((m, x) => m + weight(x), 0), 0))

/** Cuts the path into legs of about the same height, the first never the shorter. A path that fits one column stays in it. */
export function legsOf(rows: Row[]): Row[][] {
  let left = rows.reduce((n, r) => n + weight(r), 0)
  let legs = Math.min(rows.length, Math.ceil(left / MOST))
  const out: Row[][] = []
  let i = 0
  while (i < rows.length) {
    const want = Math.min(MOST, Math.ceil(left / legs))
    const leg: Row[] = []
    let has = 0
    while (i < rows.length && (leg.length === 0 || (has + weight(rows[i]) <= want && rows.length - i >= legs))) {
      has += weight(rows[i])
      leg.push(rows[i++])
    }
    out.push(leg)
    left -= has
    legs = Math.max(1, legs - 1)
  }
  return out
}

/** `turns`: false for an answer beside a question, which stays one leg. */
export const layout = (steps: FlowStep[], prefix = "n", turns = true): Layout => build([{ steps }], prefix, turns)

/** A long chart in named parts: one path through all of them, and every part starts a column of its own. */
export const layoutPhases = (phases: Phase[]): Layout => build(phases, "n", true)

function build(parts: { head?: Text; steps: FlowStep[] }[], prefix: string, turns: boolean): Layout {
  const rows: Row[] = []
  const edges: Edge[] = []
  let before: { id: string; label?: Text } | null = null
  let joins: string[] = []

  const walk = (seq: FlowStep[], at: string) =>
    seq.forEach((step, i) => {
      const row: Row = { node: { id: `${at}${i}`, step }, sides: [] }
      const id = row.node.id
      rows.push(row)
      if (before) edges.push({ kind: "path", from: before.id, to: id, ...(before.label ? { label: before.label } : {}) })
      for (const from of joins) edges.push({ kind: "join", from, to: id })
      joins = []
      before = ends(step) ? null : { id }
      if (!step.branches?.length) return
      // The path follows the last answer that goes on; when none does, the last answer.
      const main = step.branches.findLastIndex((b) => open(b.steps))
      const k = main < 0 ? step.branches.length - 1 : main
      const rejoin: string[] = []
      step.branches.forEach((b, n) => {
        if (n === k) return
        const side = layout(b.steps, `${id}.${n}.`, false)
        row.sides.push(side)
        edges.push({ kind: "side", from: id, to: side.entry, label: b.label }, ...side.edges)
        rejoin.push(...side.exits)
      })
      before = { id, label: step.branches[k].label }
      walk(step.branches[k].steps, `${id}.${k}.`)
      joins.push(...rejoin)
    })
  const starts = parts.map((p, i) => {
    const at = rows.length
    walk(p.steps, parts.length > 1 ? `${prefix}${i}:` : prefix)
    return at
  })

  const heads: Record<number, Text> = {}
  const legs: Row[][] = []
  parts.forEach((p, i) => {
    if (p.head) heads[legs.length] = p.head
    const own = rows.slice(starts[i], starts[i + 1])
    legs.push(...(turns ? legsOf(own) : [own]))
  })
  const tops = new Set(legs.slice(1).map((l) => l[0].node.id))
  for (const e of edges) if (e.kind === "path" && tops.has(e.to)) e.kind = "turn"
  const last = before as { id: string } | null
  return { legs, ...(parts.length > 1 ? { heads } : {}), edges, entry: rows[0].node.id, exits: [...(last ? [last.id] : []), ...joins] }
}
