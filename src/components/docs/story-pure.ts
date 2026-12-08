// docs/story-pure — the maths of the horizontal strip, with no DOM: siblings and next/previous, how a list is drawn, the wheel
// and its easing, and the keys. Tested in story-pure.test.ts.

export interface PageLike {
  id: string
  parent?: string
}

/** Pages with the same parent, in order; top-level pages are siblings of one another. */
export const siblingsOf = <T extends PageLike>(page: T, pages: T[]): T[] => pages.filter((p) => p.parent === page.parent)

/**
 * Where the foot links lead. The next sibling; after the last one its parent ("up"); after the last top-level page the first
 * page again ("first"). `next` is null only for a lone page with nowhere to go.
 */
export function neighbours<T extends PageLike>(page: T, pages: T[]): { prev: T | null; next: T | null; kind: "next" | "up" | "first" } {
  const sibs = siblingsOf(page, pages)
  const at = sibs.findIndex((p) => p.id === page.id)
  const prev = at > 0 ? sibs[at - 1] : null
  if (at >= 0 && at < sibs.length - 1) return { prev, next: sibs[at + 1], kind: "next" }
  const parent = page.parent ? pages.find((p) => p.id === page.parent) : undefined
  if (parent) return { prev, next: parent, kind: "up" }
  return { prev, next: sibs.find((p) => p.id !== page.id) ?? null, kind: "first" }
}

/** A list is one small card per item when it is short and its items are short; otherwise one card that runs into columns. */
export const listAsCards = (items: string[]): boolean => items.length > 0 && items.length <= 4 && items.every((x) => x.length <= 70)

// ——— the wheel ———
export const WHEEL_GAIN = 1.25
export const LERP = 0.2

/** The vertical pixels a wheel event asks for, or null to leave it native (horizontal trackpad, ctrl+wheel zoom). */
export function wheelPixels(e: { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean }, lineHeight = 16, pageHeight = 800): number | null {
  if (e.ctrlKey) return null
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return null
  const k = e.deltaMode === 1 ? lineHeight : e.deltaMode === 2 ? pageHeight : 1
  return e.deltaY * k
}

/** The range of scrollLeft: RTL counts from 0 down to a negative end. */
export const scrollBounds = (rtl: boolean, scrollWidth: number, clientWidth: number): [number, number] => {
  const span = Math.max(0, scrollWidth - clientWidth)
  return rtl ? [-span, 0] : [0, span]
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Where the easing aims after one more wheel event: from the pending aim if it is still moving, else from where the scroller is. */
export function nextTarget(current: number, pending: number | null, px: number, rtl: boolean, bounds: [number, number]): number {
  return clamp((pending ?? current) + (rtl ? -1 : 1) * px * WHEEL_GAIN, bounds[0], bounds[1])
}

/** One frame of easing; it lands on the target when within half a pixel. */
export const lerpStep = (cur: number, target: number, f = LERP): number => (Math.abs(target - cur) < 0.5 ? target : cur + (target - cur) * f)

/** Whether an inner vertical scroller can still take this wheel delta (it keeps the wheel until its edge). */
export const canInnerScroll = (top: number, max: number, dy: number): boolean => (dy > 0 && top < max - 1) || (dy < 0 && top > 1)

export type KeyMove = "next" | "prev" | "home" | "end"
/** The keys that move the strip on or back; the left and right arrows stay native. */
export function keyMove(key: string, shift = false): KeyMove | null {
  if (key === "ArrowDown" || key === "PageDown") return "next"
  if (key === "ArrowUp" || key === "PageUp") return "prev"
  if (key === " " || key === "Spacebar") return shift ? "prev" : "next"
  if (key === "Home") return "home"
  if (key === "End") return "end"
  return null
}

/** Space and Enter on a button or link belong to it, not to the strip. */
export const keyIsForControl = (key: string, interactive: boolean): boolean => interactive && (key === " " || key === "Spacebar" || key === "Enter")
