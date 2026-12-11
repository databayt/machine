// node --test src/components/notes/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { countText, errorText, groupNotes, joinNote, noteDate, noteFolder, noteLabel, notesHref, shortDate, sortNotes, splitNote, stampDate } from "./pure.ts"
import type { NoteFile } from "./types.ts"

const note = (path: string, updatedAt: string, over: Partial<NoteFile> = {}): NoteFile => ({
  path,
  title: path,
  preview: "",
  updatedAt,
  mail: null,
  event: null,
  conflict: false,
  ...over,
})

test("notesHref: the list, or one note by its encoded path", () => {
  assert.equal(notesHref("ar"), "/ar/notes/")
  assert.equal(notesHref("en", null), "/en/notes/")
  assert.equal(notesHref("en", "2026-12-02 plan.md"), "/en/notes/?f=2026-12-02%20plan.md")
  assert.equal(notesHref("ar", "a/b#c.md"), "/ar/notes/?f=a%2Fb%23c.md")
})

test("splitNote keeps the front matter verbatim and joins back to the same text", () => {
  const text = '---\ntitle: "Plan"\nevent: "u@x"\n---\n# Plan\n\nBody\n'
  const { head, body } = splitNote(text)
  assert.equal(head, '---\ntitle: "Plan"\nevent: "u@x"\n---\n')
  assert.equal(body, "# Plan\n\nBody\n")
  assert.equal(joinNote(head, body), text)
  assert.equal(joinNote(head, "changed"), head + "changed")
})

test("splitNote: no front matter, an unclosed block, CRLF and a BOM", () => {
  assert.deepEqual(splitNote("# Just text\n"), { head: "", body: "# Just text\n" })
  assert.deepEqual(splitNote("---\ntitle: x\nno end\n"), { head: "", body: "---\ntitle: x\nno end\n" })
  assert.deepEqual(splitNote(""), { head: "", body: "" })
  const crlf = "---\r\ntitle: x\r\n---\r\nbody"
  assert.deepEqual(splitNote(crlf), { head: "---\r\ntitle: x\r\n---\r\n", body: "body" })
  const bom = "﻿---\ntitle: x\n---\nhi"
  const s = splitNote(bom)
  assert.equal(joinNote(s.head, s.body), bom)
  assert.equal(s.body, "hi")
})

test("splitNote: a horizontal rule later in the body is not front matter", () => {
  assert.deepEqual(splitNote("hello\n---\nworld\n"), { head: "", body: "hello\n---\nworld\n" })
})

test("sortNotes: newest first, stable on ties, input untouched", () => {
  const input = [note("b.md", "2026-12-01T10:00:00Z"), note("a.md", "2026-12-01T10:00:00Z"), note("c.md", "2026-12-02T10:00:00Z")]
  assert.deepEqual(sortNotes(input).map((n) => n.path), ["c.md", "a.md", "b.md"])
  assert.deepEqual(input.map((n) => n.path), ["b.md", "a.md", "c.md"])
})

test("noteLabel falls back to Untitled in the reader's language", () => {
  assert.equal(noteLabel(note("a.md", "x", { title: "Hello" }), "en"), "Hello")
  assert.equal(noteLabel(note("a.md", "x", { title: "  " }), "en"), "Untitled")
  assert.equal(noteLabel(note("a.md", "x", { title: "" }), "ar"), "بلا عنوان")
})

test("noteDate: a short date, empty for nothing", () => {
  assert.match(noteDate("2026-12-02T10:00:00Z", "en"), /2026/)
  assert.equal(noteDate(null, "en"), "")
  assert.equal(noteDate("nope", "ar"), "")
})

test("errorText shows what rust said, else the general line", () => {
  assert.equal(errorText("the note is over 256 KiB").en, "the note is over 256 KiB")
  assert.equal(errorText(undefined).en, "Something went wrong. Try again.")
})

const at = (y: number, m: number, d: number, h = 12): string => new Date(y, m - 1, d, h).toISOString()

test("groupNotes: today, yesterday, 7 days, 30 days, then months of this year, then years", () => {
  const now = new Date(2026, 11, 11, 15)
  const list = [
    note("a.md", at(2026, 12, 11, 9)),
    note("b.md", at(2026, 12, 10, 23)),
    note("c.md", at(2026, 12, 5)),
    note("d.md", at(2026, 11, 20)),
    note("e.md", at(2026, 9, 3)),
    note("f.md", at(2026, 9, 1)),
    note("g.md", at(2025, 3, 1)),
    note("h.md", at(2026, 12, 25)),
  ]
  const g = groupNotes(list, now, "en")
  assert.deepEqual(g.map((x) => x.id), ["today", "yesterday", "prev7", "prev30", "m8", "y2025", "today"])
  assert.deepEqual(g.slice(0, 5).map((x) => x.label), ["Today", "Yesterday", "Previous 7 Days", "Previous 30 Days", "September"])
  assert.equal(g[5]!.label, "2025")
  assert.deepEqual(g[4]!.notes.map((n) => n.path), ["e.md", "f.md"])
  assert.equal(groupNotes(list, now, "ar")[0]!.label, "اليوم")
  assert.deepEqual(groupNotes([note("z.md", "nope")], now, "en").map((x) => x.id), ["?"])
})

test("shortDate, stampDate, noteFolder and countText", () => {
  const iso = new Date(2026, 10, 7, 7, 10).toISOString()
  assert.equal(shortDate(iso, "en"), "07/11/2026")
  assert.equal(shortDate("nope", "en"), "")
  assert.equal(stampDate(iso, "en"), "7 November 2026 at 7:10 AM")
  assert.equal(stampDate(null, "ar"), "")
  assert.match(stampDate(iso, "ar"), /2026/)
  assert.equal(noteFolder("a/b/c.md"), "a/b")
  assert.equal(noteFolder("c.md"), "")
  assert.equal(countText(0, "en"), "No notes")
  assert.equal(countText(1, "en"), "1 note")
  assert.equal(countText(12, "en"), "12 notes")
  assert.equal(countText(2, "ar"), "ملاحظتان")
  assert.equal(countText(5, "ar"), "5 ملاحظات")
  assert.equal(countText(12, "ar"), "12 ملاحظة")
})
