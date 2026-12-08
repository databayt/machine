// docs/flow-pure — where the cards of a flowchart go, with no DOM. A chart is a row of columns, some with more cards than others.
// Steps that follow each other stack in one column. A question ends its column and its answers stack in the next; the answer that
// goes on is the last of them, so the path runs on down the same column under it. A long straight path turns: down one column, across,
// and up the next. Tested in flow-pure.test.ts.
import type { FlowStep, Text } from "./config.ts"

export interface Node {
  id: string
  step: FlowStep
}
/** `up`: the column stands on the floor and reads from the bottom. */
export type Column = { kind: "stack"; up: boolean; nodes: Node[] } | { kind: "answers"; rows: Layout[] }
/** `down`: along a column. Otherwise the line crosses to the next column. */
export interface Edge {
  from: string
  to: string
  down: boolean
  label?: Text
}
export interface Layout {
  columns: Column[]
  edges: Edge[]
  /** The first card, and the cards the path goes on from. */
  entry: string
  exits: string[]
}

const ends = (s: FlowStep) => s.kind === "end" || s.kind === "fail"

/** The most cards in one column of a straight path, and in a column that starts with answers. */
const MOST = 4
const MOST_UNDER = 5

/** The cards a layout stacks on top of each other, at its tallest. */
export const tallest = (l: Layout): number => Math.max(0, ...l.columns.map((c) => (c.kind === "stack" ? c.nodes.length : c.rows.reduce((n, x) => n + tallest(x), 0))))

/** How many of `n` steps in a row share a column: all of them when few, else at least three and about half, so the path makes a U. */
export const perColumn = (n: number): number => (n <= 3 ? n : Math.min(MOST, Math.max(3, Math.ceil(n / 2))))

export function layout(steps: FlowStep[], prefix = "n"): Layout {
  const columns: Column[] = []
  const edges: Edge[] = []
  let exits: string[] = []
  let entry = ""
  let up = false
  let i = 0
  while (i < steps.length) {
    // A run: the steps up to and including the next question.
    let j = i
    while (j < steps.length && !steps[j].branches?.length) j++
    const asks = j < steps.length
    const run = steps.slice(i, asks ? j + 1 : j).map((step, k) => ({ id: `${prefix}${i + k}`, step }))
    const last = run[run.length - 1]
    // The path goes on from the last answer alone: it stays in that column, under it, while there is room.
    const before = columns.at(-1)
    const under = before?.kind === "answers" ? before.rows.at(-1)! : null
    const foot = under?.columns.length === 1 && under.columns[0].kind === "stack" && !under.columns[0].up ? under.columns[0] : null
    if (before?.kind === "answers" && foot && exits.length === 1 && exits[0] === foot.nodes.at(-1)!.id && before.rows.reduce((n, x) => n + tallest(x), 0) + run.length <= MOST_UNDER) {
      for (const n of run) {
        edges.push({ from: foot.nodes.at(-1)!.id, to: n.id, down: true })
        foot.nodes.push(n)
      }
      exits = [run.at(-1)!.id]
      up = false
      run.length = 0
    }
    const size = (asks && run.length <= MOST ? run.length : perColumn(run.length)) || 1
    for (let k = 0; k < run.length; k += size) {
      const nodes = run.slice(k, k + size)
      if (k > 0) up = !up
      for (const from of exits) edges.push({ from, to: nodes[0].id, down: false })
      nodes.slice(1).forEach((n, m) => edges.push({ from: nodes[m].id, to: n.id, down: true }))
      columns.push({ kind: "stack", up, nodes })
      exits = [nodes[nodes.length - 1].id]
      entry ||= nodes[0].id
    }
    if (asks) {
      const rows = last.step.branches!.map((b, k) => {
        const row = layout(b.steps, `${last.id}.${k}.`)
        edges.push({ from: last.id, to: row.entry, down: false, label: b.label }, ...row.edges)
        return row
      })
      // The answers that go on come last (the labels say which is which).
      rows.sort((x, y) => Number(x.exits.length > 0) - Number(y.exits.length > 0))
      columns.push({ kind: "answers", rows })
      exits = rows.flatMap((r) => r.exits)
      // One answer goes on and its column is full: the next column stands on the floor beside it. Several meet: it starts at the top.
      up = rows.length > 1 && rows.filter((x) => x.exits.length > 0).length === 1
    } else if (ends(last.step)) exits = []
    i = asks ? j + 1 : j
  }
  return { columns, edges, entry, exits }
}
