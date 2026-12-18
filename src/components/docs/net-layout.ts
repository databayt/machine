// docs/net-layout — where the chat network's nodes stand and the lines between its layers. Fixed sizes, so nothing is measured; Arabic is
// the same map mirrored. No React. (node --test src/components/docs/net-pure.test.ts)
import type { Lit } from "./net-pure.ts"
import type { NetLayer } from "./stations/net-types.ts"

export const SIZE = { w: 148, h: 30, gap: 76, row: 39, top: 34 } as const

export interface Box {
  id: string
  x: number
  y: number
}
export interface Line {
  from: string
  to: string
  d: string
  /** 0 to 1, the weaker of its two ends. */
  weight: number
}
export interface Layout {
  width: number
  height: number
  heads: { id: string; x: number }[]
  boxes: Map<string, Box>
}

export function layout(net: NetLayer[], rtl: boolean): Layout {
  const width = net.length * SIZE.w + (net.length - 1) * SIZE.gap
  const most = Math.max(...net.map((l) => l.nodes.length))
  const height = SIZE.top + most * SIZE.row
  const boxes = new Map<string, Box>()
  const heads = net.map((l, col) => {
    const left = col * (SIZE.w + SIZE.gap)
    const x = rtl ? width - left - SIZE.w : left
    const first = SIZE.top + ((most - l.nodes.length) * SIZE.row) / 2
    l.nodes.forEach((n, i) => boxes.set(n.id, { id: n.id, x, y: first + i * SIZE.row }))
    return { id: l.id, x }
  })
  return { width, height, heads, boxes }
}

/** A curve from the trailing side of `a` to the leading side of `b`. */
export function curve(a: Box, b: Box, rtl: boolean): string {
  const [x1, x2] = rtl ? [a.x, b.x + SIZE.w] : [a.x + SIZE.w, b.x]
  const [y1, y2] = [a.y + SIZE.h / 2, b.y + SIZE.h / 2]
  const mid = (x1 + x2) / 2
  return `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`
}

/** A line that passes over layers: it goes round their nodes, above or below them, whichever is nearer. */
function around(a: Box, b: Box, over: Box[], rtl: boolean): string {
  const under = Math.max(...over.map((o) => o.y + SIZE.h)) + 10
  const above = Math.min(...over.map((o) => o.y)) - 10
  const mid = (a.y + b.y + SIZE.h) / 2
  const y = Math.abs(mid - above) < Math.abs(under - mid) ? above : under
  const at = (x: number): Box => ({ id: "", x, y: y - SIZE.h / 2 })
  const xs = over.map((o) => o.x)
  const [near, far] = rtl ? [Math.max(...xs), Math.min(...xs)] : [Math.min(...xs), Math.max(...xs)]
  const out = rtl ? near + SIZE.w : near
  const back = rtl ? far : far + SIZE.w
  // `curve` leaves from a box's trailing side and lands on the leading one, so the two bends stand just outside the passed columns.
  return `${curve(a, at(rtl ? out - SIZE.w : out), rtl)}L${back} ${y}${curve(at(rtl ? back : back - SIZE.w), b, rtl).replace(/^M[^C]+/, "")}`
}

/** Every line between neighbouring layers, one path for each gap: the faint mesh behind the road. */
export const mesh = (net: NetLayer[], at: Layout, rtl: boolean): string[] =>
  net.slice(1).map((l, i) => net[i]!.nodes.flatMap((a) => l.nodes.map((b) => curve(at.boxes.get(a.id)!, at.boxes.get(b.id)!, rtl))).join(""))

/** The road: each lit layer joined to the next lit one. A layer the message skips is passed round. */
export function road(net: NetLayer[], lit: Lit[], at: Layout, rtl: boolean): Line[] {
  const on = new Map(lit.map((l) => [l.id, l]))
  const box = (n: { id: string }): Box => at.boxes.get(n.id)!
  const layers = net.map((l, col) => ({ col, nodes: l.nodes.filter((n) => on.has(n.id)) })).filter((l) => l.nodes.length > 0)
  return layers.slice(1).flatMap((to, i) => {
    const from = layers[i]!
    const over = net.slice(from.col + 1, to.col).flatMap((l) => l.nodes.map(box))
    return from.nodes.flatMap((a) =>
      to.nodes.map((b) => ({ from: a.id, to: b.id, d: over.length ? around(box(a), box(b), over, rtl) : curve(box(a), box(b), rtl), weight: Math.min(on.get(a.id)!.weight, on.get(b.id)!.weight) })),
    )
  })
}
