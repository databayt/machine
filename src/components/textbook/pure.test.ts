import assert from "node:assert/strict"
import { test } from "node:test"

import { booksOf, gradesOf, groupWaiting, parseChapters, parseLine, scanUrl } from "./pure.ts"

const book = (id: string, over: object = {}) => ({ id, grade: id.split("-")[1], title: { ar: id }, stages: { source: true, edition: false }, next: "edition", ...over })
const line = (over: object = {}) => parseLine({ stages: ["source", "edition"], books: [book("sd-g9-math"), book("sd-g12-art"), book("sd-g12-biology", { first: true })], waiting: [], ...over })!

test("a reply that is not a list is refused, a broken row is dropped", () => {
  assert.equal(parseLine({ books: "x" }), null)
  assert.equal(parseLine(null), null)
  assert.equal(line({ books: [book("sd-g1-art"), { grade: "g1" }, null] }).books.length, 1)
})
test("an older or newer kun still parses", () => {
  const b = line().books[0]
  assert.deepEqual([b.step.can, b.pages, b.agreement, b.person], [false, 0, null, null])
  assert.equal(line().loop, null)
})
test("grades go from 12 down, a book put first leads its grade", () => {
  const l = line()
  assert.deepEqual(gradesOf(l.books), ["g12", "g9"])
  assert.deepEqual(booksOf(l.books, "g12").map((b) => b.id), ["sd-g12-biology", "sd-g12-art"])
})
test("one row per book and kind, editions first, unknown books dropped", () => {
  const l = line({ waiting: [{ kind: "lesson", id: "sd-g12-art", text: "a" }, { kind: "lesson", id: "sd-g12-art", text: "b" }, { kind: "edition", id: "sd-g9-math", text: "c" }, { kind: "lesson", id: "gone", text: "d" }] })
  const rows = groupWaiting(l.waiting, l.books)
  assert.deepEqual(rows.map((r) => [r.kind, r.book.id, r.texts.length]), [["edition", "sd-g9-math", 1], ["lesson", "sd-g12-art", 2]])
})
test("a found link that is not https never reaches the screen", () => {
  const m = (url: string) => ({ id: "m1", url, title: "t" })
  const [c] = parseChapters({ chapters: [{ chapter: "c3", lessons: [{ key: "c3/l4", materials: [m("https://a.org"), m("javascript:alert(1)")] }] }, {}] })
  assert.deepEqual(c.lessons[0].materials.map((x) => x.url), ["https://a.org"])
  assert.deepEqual(parseChapters(null), [])
})
test("the pages a person looks at open in the book's own scan", () => {
  const [b] = line({ books: [book("sd-g12-physical-education", { review: { open: [58], unreadable: [19, "x", 22], ask: 1 } })] }).books
  assert.deepEqual(b.review, { open: [58], unreadable: [19, 22], ask: false })
  assert.equal(line().books[0].review, null)
  assert.equal(scanUrl(b.id, 19), "https://cdn.databayt.org/catalog/sd/g12/physical-education/textbook.pdf#page=19")
  assert.equal(scanUrl("../x", 1), null)
})
