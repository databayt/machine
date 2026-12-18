// docs/net-layout — where the nodes of a message's road stand and the lines between them. Fixed sizes, so nothing is measured; Arabic is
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
}
export interface Layout {
  width: number
  height: number
  heads: { id: string; x: number }[]
  boxes: Map<string, Box>
}

export function layout(net: NetLayer[], rtl: boolean): Layout {
  const width = Math.max(0, net.length * (SIZE.w + SIZE.gap) - SIZE.gap)
  const most = Math.max(0, ...net.map((l) => l.nodes.length))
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

/** The layers of the road alone: what is chosen, without what only stood by (under half) and without the layers passed over. */
export const onRoad = (net: NetLayer[], lit: Lit[]): NetLayer[] => {
  const on = new Set(lit.filter((l) => l.weight >= 0.5).map((l) => l.id))
  return net.map((l) => ({ ...l, nodes: l.nodes.filter((n) => on.has(n.id)) })).filter((l) => l.nodes.length > 0)
}

/** The road's lines: each layer of `onRoad` joined to the next. */
export const road = (net: NetLayer[], at: Layout, rtl: boolean): Line[] =>
  net.slice(1).flatMap((to, i) => net[i]!.nodes.flatMap((a) => to.nodes.map((b) => ({ from: a.id, to: b.id, d: curve(at.boxes.get(a.id)!, at.boxes.get(b.id)!, rtl) }))))
