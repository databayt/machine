// space — the form's pure side: a first draft per kind, the shared file, and what an own space shows of the app
// (node --test src/components/space/pure.test.ts).
import type { NavNode, SettingsChild } from "../shell/nav.ts"
import { STARTS } from "./config.ts"
import type { Area, Space, SpaceKind } from "./types.ts"

/** The limits Rust checks again (`validation.rs`). */
export const MAX_AREAS = 8
export const MAX_STARTERS = 6

/** The areas a person or a company starts from, in their language; they change every word of it. */
export const startAreas = (kind: SpaceKind, isAr: boolean): Area[] =>
  STARTS[kind].map((a) => ({ id: "", name: isAr ? a.name.ar : a.name.en, about: isAr ? a.about.ar : a.about.en, starters: a.starters.map((s) => (isAr ? s.ar : s.en)) }))

export const draft = (kind: SpaceKind, isAr: boolean): Space => ({ on: true, kind, name: "", about: "", rules: "", folder: "", areas: startAreas(kind, isAr) })

const words = (areas: readonly Area[]) => JSON.stringify(areas.map((a) => [a.name, a.about, a.starters]))

/** Another kind: areas nobody has changed follow it, written ones stay. */
export function withKind(s: Space, kind: SpaceKind, isAr: boolean): Space {
  const untouched = words(s.areas) === words(startAreas(s.kind, true)) || words(s.areas) === words(startAreas(s.kind, false))
  return { ...s, kind, areas: untouched ? startAreas(kind, isAr) : s.areas }
}

/** Whether two setups have the same areas under the same names, in the same order: what the app shows outside the form. */
export function sameAreas(a: Space | null, b: Space | null): boolean {
  const list = (s: Space | null) => JSON.stringify(s?.areas.filter((x) => x.name.trim()).map((x) => [x.id, x.name.trim(), x.starters.filter((q) => q.trim())]) ?? [])
  return list(a) === list(b)
}

/** The mark a shared file carries. */
const FORMAT = "kun-setup"

/** A setup as a colleague gets it: the words, never the folder (a path on this computer) nor whether it is on. */
export function pack(s: Space): string {
  const areas = s.areas.map(({ name, about, starters }) => ({ name, about, starters }))
  return JSON.stringify({ format: FORMAT, version: 1, kind: s.kind, name: s.name, about: s.about, rules: s.rules, areas }, null, 2)
}

const str = (v: unknown): string => (typeof v === "string" ? v : "")
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** A shared file read into the form, over this computer's own folder; null when it is not one. It is shown, never saved by itself. */
export function unpack(text: string, now: Space | null): Space | null {
  let v: Record<string, unknown>
  try {
    v = rec(JSON.parse(text))
  } catch {
    return null
  }
  if (v.format !== FORMAT || v.version !== 1 || !Array.isArray(v.areas)) return null
  const areas = v.areas.map(rec).map((a) => ({ id: "", name: str(a.name), about: str(a.about), starters: (Array.isArray(a.starters) ? a.starters : []).map(str).filter(Boolean) }))
  // An area this computer already has keeps its id, so its chats stay with it.
  const taken = new Set<string>()
  for (const a of areas) {
    const same = now?.areas.find((x) => x.name === a.name && !taken.has(x.id))
    if (same) taken.add((a.id = same.id))
  }
  return { on: true, kind: v.kind === "company" ? "company" : "person", name: str(v.name), about: str(v.about), rules: str(v.rules), folder: now?.folder ?? "", areas }
}

const OWN_PARENTS = ["sessions", "terminal", "plugins", "settings"]
/** databayt's own pages in Settings: its mail, delivery, engine, jobs and accounts. */
const OWN_HIDDEN = ["mail", "delivery", "engine", "jobs", "accounts"]

/** Settings' cards in an own space. */
export const ownSettings = (children: SettingsChild[], own: boolean): SettingsChild[] => (own ? children.filter((c) => !OWN_HIDDEN.includes(c.id)) : children)

/** The sidebar's tree in an own space: the chat's tools and the settings, none of databayt's places. */
export const ownTree = (tree: NavNode[], own: boolean): NavNode[] =>
  own ? tree.filter((n) => OWN_PARENTS.includes(n.id)).map((n) => (n.id === "settings" ? { ...n, children: n.children?.filter((c) => !OWN_HIDDEN.includes(c.id)) } : n)) : tree
