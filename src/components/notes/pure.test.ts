// node --test src/components/notes/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { errorText, joinNote, noteDate, noteLabel, notesHref, sortNotes, splitNote } from "./pure.ts"
import type { NoteFile } from "./types.ts"

const note = (path: string, updatedAt: string, over: Partial<NoteFile> = {}): NoteFile => ({
  path,
  title: path,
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
