// node --test src/components/chat/mention.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { MediaItem } from "../media/types.ts"
import { withReferences, fromPath } from "./attach.ts"
import {
  dirsOf,
  filterAssets,
  insertAt,
  insertTag,
  isPathQuery,
  localRefs,
  maskTags,
  mentionContext,
  mentionEntries,
  mergeDirs,
  parseTags,
  protectTags,
  removeMention,
  tagAttachments,
  type PathMatch,
} from "./mention-pure.ts"

const ctx = (text: string, caret = text.length) => mentionContext(text, caret)

test("the context: at the start, after a space, after a bracket or a quote", () => {
  assert.deepEqual(ctx("@~/mac"), { start: 0, fragment: "~/mac", quoted: false })
  assert.deepEqual(ctx("look at @src/co"), { start: 8, fragment: "src/co", quoted: false })
  assert.deepEqual(ctx("(@~/"), { start: 1, fragment: "~/", quoted: false })
  assert.deepEqual(ctx('"@a'), { start: 1, fragment: "a", quoted: false })
  assert.deepEqual(ctx("@"), { start: 0, fragment: "", quoted: false })
  assert.deepEqual(ctx("line one\n@x"), { start: 9, fragment: "x", quoted: false })
})

test("an address or a word with an at-sign is not a tag", () => {
  assert.equal(ctx("mail me at a@b.com"), null)
  assert.equal(ctx("a@b"), null)
  assert.equal(ctx("user@host:~/x"), null)
  assert.equal(ctx("@a b"), null) // a space ended it
  assert.deepEqual(parseTags("write to a@b.com now"), [])
})

test("a path with spaces is quoted, and the context works inside the open quote", () => {
  assert.deepEqual(ctx('@"~/My Fi'), { start: 0, fragment: "~/My Fi", quoted: true })
  assert.deepEqual(ctx('see @"~/My Files/a.pdf" and'), null) // closed before the caret
  const closed = 'see @"~/My Files/a.pdf" and'
  assert.deepEqual(ctx(closed, closed.indexOf('" and')), { start: 4, fragment: "~/My Files/a.pdf", quoted: true }) // the caret is still inside
  assert.deepEqual(ctx('see @"~/My Files/', 17), { start: 4, fragment: "~/My Files/", quoted: true })
})

test("Arabic text around a tag", () => {
  assert.deepEqual(ctx("افتح @~/مستندات/"), { start: 5, fragment: "~/مستندات/", quoted: false })
  const t = "راجع @~/a/b.md، ثم أصلح"
  assert.deepEqual(parseTags(t).map((x) => x.path), ["~/a/b.md"])
  assert.equal(ctx("كلمة@x"), null)
})

test("tags: all of them, with offsets, trailing punctuation left out", () => {
  const text = "compare @~/a/x.ts, @src/b.ts; and @\"~/My Files/c.pdf\"."
  const tags = parseTags(text)
  assert.deepEqual(tags.map((x) => x.path), ["~/a/x.ts", "src/b.ts", "~/My Files/c.pdf"])
  assert.equal(text.slice(tags[0]!.start, tags[0]!.end), "@~/a/x.ts")
  assert.equal(text.slice(tags[2]!.start, tags[2]!.end), '@"~/My Files/c.pdf"')
  for (const [raw, path] of [["see @a/b.", "a/b"], ["(@a/b)", "a/b"], ["@a/b!?", "a/b"], ["@a/b،", "a/b"], ["@a/b؟", "a/b"], ["@a/b؛", "a/b"], ["@a/b:", "a/b"]]) {
    assert.equal(parseTags(raw!)[0]?.path, path, raw)
  }
  assert.deepEqual(parseTags("just @ alone"), [])
  assert.deepEqual(parseTags('@"unclosed path'), [])
  assert.equal(parseTags("@~/a.ts.")[0]?.path, "~/a.ts")
})

test("masking keeps offsets; no word inside a tag survives for the readers of the words", () => {
  const text = "edit @~/video/edit/clip.mp4 now"
  const m = maskTags(text)
  assert.equal(m.length, text.length)
  assert.ok(!m.includes("video"))
  assert.equal(m.replace(/\s+/g, " "), "edit now")
  assert.equal(maskTags("no tags here"), "no tags here")
})

test("refine keeps tags as they are", () => {
  const p = protectTags("tidy @~/a/b.md and @src/c.ts")
  assert.ok(!p.text.includes("@"))
  assert.equal(p.restore(p.text), "tidy @~/a/b.md and @src/c.ts")
  assert.equal(p.restore("Please tidy ⟦1⟧ now"), "Please tidy @src/c.ts now @~/a/b.md")
  assert.equal(protectTags("plain").restore("plain!"), "plain!")
})

test("insert: a folder goes on, a file ends with a space, quotes for spaces", () => {
  const c = ctx("look @~/ma")!
  assert.deepEqual(insertTag("look @~/ma", c, 10, "~/machine/", false), { text: "look @~/machine/", caret: 16 })
  assert.deepEqual(insertTag("look @~/ma", c, 10, "~/machine/", true), { text: "look @~/machine/ ", caret: 17 })
  assert.deepEqual(insertTag("look @~/ma", c, 10, "~/a.ts", true), { text: "look @~/a.ts ", caret: 13 })
  // a space already follows: none is added, the caret steps over it
  const mid = "look @~/ma now"
  assert.deepEqual(insertTag(mid, ctx(mid, 10)!, 10, "~/a.ts", true), { text: "look @~/a.ts now", caret: 13 })
  // spaces in the path
  assert.deepEqual(insertTag("@~/My", ctx("@~/My")!, 5, "~/My Files/", false), { text: '@"~/My Files/', caret: 13 })
  assert.deepEqual(insertTag('@"~/My Fi', ctx('@"~/My Fi')!, 9, "~/My Files/a.pdf", true), { text: '@"~/My Files/a.pdf" ', caret: 20 })
  // an already closed quote after the caret is replaced
  const q = '@"~/My Fi" go'
  assert.equal(insertTag(q, ctx(q, 9)!, 9, "~/My Files/a.pdf", true).text, '@"~/My Files/a.pdf" go')
})

test("several tags in one message resolve to attachments; a missing one is plain text", () => {
  const found: (PathMatch | null)[] = [
    { path: "/Users/a/machine/", shown: "~/machine/", dir: true },
    null,
    { path: "/Users/a/notes.md", shown: "~/notes.md", dir: false },
  ]
  const att = tagAttachments(found)
  assert.deepEqual(att.map((a) => [a.kind, a.ref]), [["folder", "/Users/a/machine"], ["file", "/Users/a/notes.md"]])
  assert.deepEqual(dirsOf(att), ["/Users/a/machine"])
  const sent = withReferences("read @~/machine/ @~/nope", att)
  assert.ok(sent.startsWith("read @~/machine/ @~/nope"))
  assert.deepEqual(localRefs(sent), ["/Users/a/machine", "/Users/a/notes.md"])
  assert.deepEqual(localRefs("no refs"), [])
  assert.deepEqual(localRefs(withReferences("x", [{ key: "k", kind: "link", title: "t", ref: "https://x.y" }])), [])
  assert.deepEqual(localRefs(withReferences("x", [fromPath("C:\\Users\\a\\f.txt")])), ["C:\\Users\\a\\f.txt"])
})

test("a chat keeps its folders: merged, deduplicated, capped", () => {
  let d = mergeDirs([], ["/a", "/b"])
  d = mergeDirs(d, ["/b", "/c"])
  assert.deepEqual(d, ["/a", "/b", "/c"])
  assert.deepEqual(mergeDirs(d, undefined), d)
  assert.equal(mergeDirs([], Array.from({ length: 30 }, (_, i) => `/d${i}`)).length, 20)
  assert.equal(mergeDirs(Array.from({ length: 20 }, (_, i) => `/d${i}`), ["/new"]).at(-1), "/new")
})

const asset = (id: string, en: string, ar: string, kind = "image", thumb = ""): MediaItem => ({ id, kind, title_en: en, title_ar: ar, thumb, url: `https://cdn/${id}`, width: 1, height: 1, duration: 0, lang: "" })
const lib = [
  asset("a1", "School courtyard", "فناء المدرسة", "image", "t1"),
  asset("a2", "Admission film", "فيديو القبول", "video"),
  asset("a3", "Logo", "الشعار"),
  asset("a4", "x4", ""),
  asset("a5", "x5", ""),
  asset("a6", "x6", ""),
  ...Array.from({ length: 12 }, (_, i) => asset(`b${i}`, `Banner ${i}`, `لافتة ${i}`)),
]

test("assets: a bare @ gives five, a word filters in both languages with the Arabic folding, eight at most", () => {
  assert.equal(filterAssets(lib, "").length, 5)
  assert.deepEqual(filterAssets(lib, "court").map((a) => a.id), ["a1"])
  assert.deepEqual(filterAssets(lib, "فناء").map((a) => a.id), ["a1"])
  assert.deepEqual(filterAssets(lib, "المدرسه").map((a) => a.id), ["a1"]) // taa marbuta folded, the article dropped
  assert.deepEqual(filterAssets(lib, "الشعار").map((a) => a.id), ["a3"])
  assert.deepEqual(filterAssets(lib, "a2").map((a) => a.id), ["a2"]) // by id
  assert.equal(filterAssets(lib, "banner").length, 8)
  assert.equal(filterAssets(lib, "لافتة").length, 8)
  assert.deepEqual(filterAssets(null, "x"), [])
  assert.deepEqual(filterAssets([], ""), [])
})

test("a path query gives files only", () => {
  for (const q of ["~/x", "/usr", "./a", "../b", "src/co", "a/b"]) {
    assert.equal(isPathQuery(q), true, q)
    assert.deepEqual(filterAssets(lib, q), [], q)
  }
  assert.equal(isPathQuery("court"), false)
  const files: PathMatch[] = [{ path: "/h/a/", shown: "~/a/", dir: true }]
  const rows = mentionEntries({ fragment: "~/", files, assets: lib, isAr: false })
  assert.ok(rows.every((r) => r.group === 4))
})

test("the menu's groups: files first (with ~/ on a bare @), then assets; no assets group when there are none", () => {
  const files: PathMatch[] = [{ path: "/r/src/", shown: "src/", dir: true }, { path: "/r/a.md", shown: "a.md", dir: false }]
  const bare = mentionEntries({ fragment: "", files, assets: lib, isAr: false })
  assert.deepEqual(bare.map((r) => r.group), [4, 4, 4, 5, 5, 5, 5, 5])
  assert.equal(bare[0]!.value, "~/")
  assert.deepEqual([bare[1]!.dir, bare[1]!.complete, bare[2]!.dir, bare[2]!.complete], [true, false, false, true])
  const word = mentionEntries({ fragment: "court", files: [], assets: lib, isAr: false })
  assert.deepEqual(word.map((r) => [r.kind, r.group, r.title, r.hint, r.thumb]), [["asset", 5, "School courtyard", "Image", "t1"]])
  const ar = mentionEntries({ fragment: "القبول", files: null, assets: lib, isAr: true })
  assert.deepEqual(ar.map((r) => [r.title, r.hint]), [["فيديو القبول", "فيديو"]])
  assert.equal(mentionEntries({ fragment: "", files, assets: null, isAr: false }).some((r) => r.group === 5), false)
  assert.equal(mentionEntries({ fragment: "", files, assets: [], isAr: false }).some((r) => r.group === 5), false)
  // inside a folder: "This folder" ends the tag, the rest go on
  const inside = mentionEntries({ fragment: "~/r/", files, assets: lib, isAr: false })
  assert.deepEqual([inside[0]!.title, inside[0]!.complete, inside[0]!.value], ["This folder", true, "~/r/"])
  assert.equal(mentionEntries({ fragment: "~/r/", files: [], assets: null, isAr: false }).length, 0)
})

test("after an asset is picked the typed @word is gone, with no double space", () => {
  const r = (text: string) => {
    const c = ctx(text)!
    return removeMention(text, c, text.length)
  }
  assert.deepEqual(r("see @cour"), { text: "see", caret: 3 })
  assert.deepEqual(removeMention("see @cour now", ctx("see @cour now", 9)!, 9), { text: "see now", caret: 4 })
  assert.deepEqual(r("@cour"), { text: "", caret: 0 })
  assert.deepEqual(removeMention("@cour now", ctx("@cour now", 5)!, 5), { text: "now", caret: 0 })
  assert.deepEqual(removeMention('see @"My ph" now', ctx('see @"My ph" now', 11)!, 11), { text: "see now", caret: 4 })
  assert.deepEqual(removeMention("a\n@x", ctx("a\n@x")!, 4), { text: "a\n", caret: 2 })
})

test("the @ button: at the start, in the middle, at the end", () => {
  assert.deepEqual(insertAt("", 0), { text: "@", caret: 1 })
  assert.deepEqual(insertAt("hello", 0), { text: "@hello", caret: 1 })
  assert.deepEqual(insertAt("hello", 5), { text: "hello @", caret: 7 })
  assert.deepEqual(insertAt("hello ", 6), { text: "hello @", caret: 7 })
  assert.deepEqual(insertAt("hello world", 6), { text: "hello @world", caret: 7 })
  assert.deepEqual(insertAt("hello world", 5), { text: "hello @ world", caret: 7 })
  assert.deepEqual(insertAt("(x", 1), { text: "(@x", caret: 2 })
  assert.deepEqual(insertAt("a\n", 2), { text: "a\n@", caret: 3 })
  // the menu opens because a tag is now under the caret
  const out = insertAt("hello", 5)
  assert.deepEqual(mentionContext(out.text, out.caret), { start: 6, fragment: "", quoted: false })
})
