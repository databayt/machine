// textbook — the shape of kun's `textbook.mjs list --json`, read defensively, and the order the tabs show it in.

export type L = { en: string; ar: string }
export type Step = { can: boolean; why: string | null }
export type Book = {
  id: string
  grade: string
  title: L
  stages: Record<string, boolean>
  next: string | null
  agreement: number | null
  edition: string | null
  inUse: string | null
  pages: number
  pagesDone: number
  lessons: number
  lessonsCut: number
  packs: number
  unreadable: number
  first: boolean
  /** Put first by the engine's own policy: the app cannot put it back in line. */
  fixed: boolean
  step: Step
  person: { verdict: string; on: string } | null
  /** The pages of a held-back book: still disputed, unreadable in print, and whether a person's OK is what is missing. */
  review: { open: number[]; unreadable: number[]; ask: boolean } | null
}
export type Wait = { kind: string; id: string; text: string }
export type Loop = { paused: boolean; running: boolean; ticks: string[]; last: { on: string; text: string } | null }
export type Line = { remote: boolean; stages: string[]; books: Book[]; waiting: Wait[]; loop: Loop | null }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null)
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

const pageNos = (v: unknown): number[] => arr(v).filter((n): n is number => Number.isInteger(n) && (n as number) > 0)

/** The printed page itself: the book's PDF on the CDN, opened at that page. Null for an id that is not a book's. */
export function scanUrl(id: string, page: number): string | null {
  const m = /^([a-z]{2,})-(g\d{1,2})-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(id)
  return m ? `https://cdn.databayt.org/catalog/${m[1]}/${m[2]}/${m[3]}/textbook.pdf#page=${page}` : null
}

function parseBook(v: unknown): Book | null {
  const b = obj(v)
  const id = str(b.id)
  const grade = str(b.grade)
  if (!id || !grade) return null
  const f = obj(b.facts)
  const t = obj(b.title)
  const name = str(t.ar) ?? str(t.en) ?? id
  const person = obj(b.person)
  const review = obj(b.review)
  return {
    id,
    grade,
    title: { en: str(t.en) ?? name, ar: name },
    stages: Object.fromEntries(Object.entries(obj(b.stages)).map(([k, x]) => [k, x === true])),
    next: str(b.next),
    agreement: typeof b.agreement === "number" ? b.agreement : null,
    edition: str(b.edition),
    inUse: str(b.inUse),
    pages: num(f.pages),
    pagesDone: num(f.pagesDone),
    lessons: num(f.lessons),
    lessonsCut: num(f.lessonsCut),
    packs: num(f.packs),
    unreadable: arr(b.unreadable).length,
    first: b.first === true,
    fixed: b.fixed === true,
    step: { can: obj(b.step).can === true, why: str(obj(b.step).why) },
    person: str(person.verdict) ? { verdict: str(person.verdict)!, on: str(person.on) ?? "" } : null,
    review: b.review ? { open: pageNos(review.open), unreadable: pageNos(review.unreadable), ask: review.ask === true } : null,
  }
}

export function parseLine(v: unknown): Line | null {
  const d = obj(v)
  if (!Array.isArray(d.books)) return null
  const loop = obj(d.loop)
  const last = obj(loop.last)
  return {
    remote: d.remote === true,
    stages: arr(d.stages).filter((s): s is string => typeof s === "string"),
    books: d.books.map(parseBook).filter((b): b is Book => b !== null),
    waiting: arr(d.waiting).flatMap((w) => {
      const x = obj(w)
      const id = str(x.id)
      return id ? [{ kind: str(x.kind) ?? "", id, text: str(x.text) ?? "" }] : []
    }),
    loop: d.loop
      ? {
          paused: loop.paused === true,
          running: loop.running === true,
          ticks: arr(loop.ticks).filter((s): s is string => typeof s === "string"),
          last: str(last.text) ? { on: str(last.on) ?? "", text: str(last.text)! } : null,
        }
      : null,
  }
}

export type Material = { id: string; kind: string; title: string; url: string; source: string; why: string }
export type Chapter = { chapter: string; title: string; lessons: { key: string; title: string; materials: Material[] }[] }

export function parseChapters(v: unknown): Chapter[] {
  return arr(obj(v).chapters).flatMap((c) => {
    const x = obj(c)
    const chapter = str(x.chapter)
    if (!chapter) return []
    const lessons = arr(x.lessons).map((l) => {
      const y = obj(l)
      const materials = arr(y.materials).flatMap((m) => {
        const z = obj(m)
        const [id, url] = [str(z.id), str(z.url)]
        return id && url?.startsWith("https://") ? [{ id, url, kind: str(z.kind) ?? "", title: str(z.title) ?? url, source: str(z.source) ?? "", why: str(z.why) ?? "" }] : []
      })
      return { key: str(y.key) ?? "", title: str(y.title) ?? "", materials }
    })
    return [{ chapter, title: str(x.title) ?? chapter, lessons }]
  })
}

const gradeNo = (g: string) => Number(g.replace(/\D/g, "")) || 0
export const doneCount = (b: Book): number => Object.values(b.stages).filter(Boolean).length

/** The grades that have books, the line's own order: 12 down to 1. */
export const gradesOf = (books: Book[]): string[] => [...new Set(books.map((b) => b.grade))].sort((a, b) => gradeNo(b) - gradeNo(a))

/** One grade's books: the ones put first, then the furthest along, then by name. */
export const booksOf = (books: Book[], grade: string): Book[] =>
  books
    .filter((b) => b.grade === grade)
    .sort((a, b) => Number(b.first) - Number(a.first) || doneCount(b) - doneCount(a) || a.title.ar.localeCompare(b.title.ar, "ar"))

/** One row per book and kind: 27 lessons of one book that cannot be placed are one thing to look at. */
export function groupWaiting(waiting: Wait[], books: Book[]): { kind: string; book: Book; texts: string[] }[] {
  const byId = new Map(books.map((b) => [b.id, b]))
  const rows = new Map<string, { kind: string; book: Book; texts: string[] }>()
  for (const w of waiting) {
    const book = byId.get(w.id)
    if (!book) continue
    const key = `${w.kind}:${w.id}`
    const row = rows.get(key) ?? { kind: w.kind, book, texts: [] }
    row.texts.push(w.text)
    rows.set(key, row)
  }
  const rank = ["materials", "edition", "pages", "book", "lesson"]
  return [...rows.values()].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || gradeNo(b.book.grade) - gradeNo(a.book.grade))
}
