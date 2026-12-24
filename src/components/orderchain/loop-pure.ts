// orderchain — where the parts of the drawn loop stand. Drawn from the left; in Arabic the whole drawing is mirrored, words are not.

export const LOOP = { width: 620, height: 168 }
export type Box = { id: string; x: number; y: number; w: number; h: number; round?: boolean }

/** What is known and what is asked are compared; the difference becomes a formula, the AI answers it, and the check goes back. */
const BOXES: readonly Box[] = [
  { id: "ref", x: 1, y: 4, w: 104, h: 36 },
  { id: "intent", x: 1, y: 60, w: 104, h: 36 },
  { id: "compare", x: 143, y: 35, w: 30, h: 30, round: true },
  { id: "signal", x: 211, y: 32, w: 104, h: 36 },
  { id: "ai", x: 353, y: 32, w: 104, h: 36 },
  { id: "out", x: 495, y: 32, w: 124, h: 36 },
  { id: "feedback", x: 282, y: 128, w: 140, h: 36 },
]
export const PARTS: readonly string[] = BOXES.map((b) => b.id)
export const boxes = (rtl: boolean): Box[] => BOXES.map((b) => ({ ...b, x: rtl ? LOOP.width - b.x - b.w : b.x }))

type Point = [number, number]
/** Each arrow as its corners; the last one is where the head is. */
const ARROWS: readonly Point[][] = [
  [[105, 22], [158, 22], [158, 35]],
  [[105, 78], [124, 78], [124, 50], [143, 50]],
  [[173, 50], [211, 50]],
  [[315, 50], [353, 50]],
  [[457, 50], [495, 50]],
  [[557, 68], [557, 146], [422, 146]],
  [[282, 146], [158, 146], [158, 65]],
]
const HEAD = 6
/** The line and the head of every arrow, as SVG paths. */
export function arrows(rtl: boolean): { line: string; head: string }[] {
  const at = ([x, y]: Point): Point => [rtl ? LOOP.width - x : x, y]
  return ARROWS.map((points) => {
    const p = points.map(at)
    const [from, to] = [p[p.length - 2], p[p.length - 1]]
    const [dx, dy] = [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])]
    const base: Point = [to[0] - dx * HEAD, to[1] - dy * HEAD]
    const side = HEAD * 0.7
    return {
      line: `M${p.map((q) => q.join(" ")).join("L")}`,
      head: `M${to.join(" ")}L${base[0] - dy * side} ${base[1] - dx * side}L${base[0] + dy * side} ${base[1] + dx * side}Z`,
    }
  })
}

/** The part that is lit: the step's own. A part the drawing does not have lights nothing. */
export const litOf = (part: string | null | undefined): string | null => (part && PARTS.includes(part) ? part : null)
