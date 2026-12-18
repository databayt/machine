// node --test src/components/repositories/books.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { bookFile, SHELVES } from "./books.ts"
import { byGroup, tabOf } from "./config.ts"

const all = SHELVES.flatMap((s) => s.books)

test("every book has its own folder name, an author and a reason in both languages", () => {
  assert.equal(new Set(all.map((b) => b.slug)).size, all.length)
  assert.equal(new Set(SHELVES.map((s) => s.id)).size, SHELVES.length)
  for (const b of all) {
    assert.match(b.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.ok(b.title && b.author && b.why.en, b.slug)
    assert.match(b.why.ar, /[\u0600-\u06ff]/, b.slug)
  }
})

test("a cover is on the CDN for every book that says so, and for no other", () => {
  const lock = JSON.parse(readFileSync(new URL("./books.lock.json", import.meta.url), "utf8")) as Record<string, { sha256: string; from: string }>
  assert.deepEqual(Object.keys(lock).sort(), all.filter((b) => !b.bare).map((b) => b.slug).sort())
  assert.equal(bookFile("rework", "cover.webp"), "https://cdn.databayt.org/kun/library/rework/cover.webp")
  assert.equal(bookFile("rework", "book.pdf"), "https://cdn.databayt.org/kun/library/rework/book.pdf")
})

test("the ten books kun decides with are all here", () => {
  for (const slug of ["ceo-excellence", "the-hard-thing-about-hard-things", "working-backwards", "traction-eos", "high-output-management", "the-lean-startup", "the-mom-test", "crossing-the-chasm", "working-in-public", "obviously-awesome"]) assert.ok(all.some((b) => b.slug === slug), slug)
})

test("references stand on their shelves, and an older kun's list stays one list", () => {
  const got = byGroup([{ group: "media", n: 1 }, { group: "computer", n: 2 }, { group: "new", n: 3 }, { n: 4 }])
  assert.deepEqual(got.map((g) => [g.name.en, g.items.map((i) => i.n)]), [["Computer use and voice", [2]], ["Video and pictures", [1]], ["More", [3, 4]]])
  assert.deepEqual(byGroup([{ n: 1 }, { n: 2 }] as { group?: string; n: number }[]).map((g) => [g.name.en, g.items.length]), [["References", 2]])
  assert.deepEqual(byGroup([]), [])
  assert.deepEqual([tabOf("books"), tabOf("zzz"), tabOf(null)], ["books", "repos", "repos"])
})
