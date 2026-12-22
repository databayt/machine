// chat — a rehearsal's buttons: finds what a person would press on the page and presses it (a developer's build; rehearsal.tsx)

const PRESSABLE = 'button, a[href], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"]'
const seen = (el: Element): boolean => el.getClientRects().length > 0 && !el.closest("[hidden]")
const nameOf = (el: Element): string => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim()

/**
 * The newest thing on the page with this name, or null while it is not there or cannot be pressed yet. `option:2` is the second choice of
 * the open question; any other name is a button's words, whole first, then as its beginning.
 */
export function pressable(name: string): HTMLElement | null {
  const nth = /^option:(\d+)$/.exec(name)
  if (nth) return [...document.querySelectorAll<HTMLElement>('[role="radio"], [role="checkbox"]')].filter((el) => seen(el) && !!el.closest('[role="group"]'))[Number(nth[1]) - 1] ?? null
  const all = [...document.querySelectorAll<HTMLElement>(PRESSABLE)].filter((el) => seen(el) && !el.matches(":disabled, [aria-disabled=true]"))
  return all.findLast((el) => nameOf(el) === name) ?? all.findLast((el) => nameOf(el).startsWith(name)) ?? null
}
