// pack — formula ids across the two layouts of kun's departments/ (databayt/kun#439).
//
// kun renamed every formula (`video.stage.brief` -> `video.script.brief`). The app reads whichever layout the
// local kun checkout has, so an id that came from kun data (a list, a task, a message) may be old or new:
// compare it with `same`, never `===`. An id the app writes down itself is the new one. An id the app SENDS
// back to kun is the one the formula list gave (`listedId`), never a constructed or converted one.
import renames from "./renames.json" with { type: "json" }

const TABLE: Readonly<Record<string, string>> = renames

/** The new id of a formula: an old id maps to its new one; any other id (new, or unknown) comes back unchanged. */
export function canonical(id: string): string {
  return !id.startsWith("$") && Object.hasOwn(TABLE, id) ? (TABLE[id] as string) : id
}

/** Whether two ids name one formula, whichever layout each came from. */
export const same = (a: string, b: string): boolean => a === b || canonical(a) === canonical(b)

/** The id a formula list gave for the formula named by `id` (any layout), or null when the list lacks it. */
export function listedId(list: readonly { id: string }[] | null | undefined, id: string): string | null {
  return list?.find((f) => same(f.id, id))?.id ?? null
}

/** The stage discussion: the video agent on the read-only route (old id `video.spec.stage`). */
export const SPEC_FORMULA = "video.production.spec"

/** Whether a message's formula is the stage discussion. */
export const isSpecFormula = (id: string | null | undefined): boolean => !!id && same(id, SPEC_FORMULA)

// The formulas that work on an existing film, as the old layout named them (a stage, an order, a gate, continue,
// run, the spec); the new ids come from the table, so a rename in kun never needs a second list here.
const FILM_OLD = /^video\.(stage|order|gate)\.|^video\.film\.(continue|run)$|^video\.spec\.stage$/
const FILM_NEW = new Set(Object.keys(TABLE).filter((k) => !k.startsWith("$") && FILM_OLD.test(k)).map(canonical))

/** Whether a formula works on an existing film (it takes the selected film as `project`); `video.production.plan` does not. */
export const isFilmFormula = (id: string): boolean => FILM_NEW.has(canonical(id)) || FILM_OLD.test(id)
