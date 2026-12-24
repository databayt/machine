// docs/under-pure — one folder of the guide as a guide of its own: everything under `id`, with its direct children made
// top pages. A page follows its parent in the list, so one pass finds them all.

export function under<T extends { id: string; parent?: string }>(id: string, pages: T[]): T[] {
  const inside = new Set([id])
  const out: T[] = []
  for (const p of pages) {
    if (!p.parent || !inside.has(p.parent)) continue
    inside.add(p.id)
    out.push(p.parent === id ? { ...p, parent: undefined } : p)
  }
  return out
}
