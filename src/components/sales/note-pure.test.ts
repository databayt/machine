import assert from "node:assert/strict"
import { test } from "node:test"

import { onReturn } from "./note-pure.ts"

const at = (text: string) => onReturn(text, text.length, text.length)

test("a dash line starts the next with a dash", () => {
  assert.deepEqual(at("- العرض الفني."), { from: 14, to: 14, insert: "\n- " })
})

test("a numbered line counts on", () => {
  assert.equal(at("a\n2) b")?.insert, "\n3) ")
})

test("return on an empty mark takes it away", () => {
  assert.deepEqual(at("a\n- "), { from: 2, to: 4, insert: "" })
})

test("plain words, a selection and a link are left alone", () => {
  assert.equal(at("hello"), null)
  assert.equal(onReturn("- a", 0, 3), null)
  assert.equal(at("-5 degrees"), null)
})

import { lineDirs, toLines, toText } from "./note-pure.ts"

test("the lines join back to the very same text", () => {
  for (const text of ["", "a", "a\n", "\n\na\n\n\nb\n", "- x\n\n{school} مرحبا\n"]) assert.equal(toText(toLines(text)), text)
})

test("a blank line is a line of its own", () => {
  assert.deepEqual(toLines("a\n\nb"), ["a", "", "b"])
})

test("a blank or a link does not decide the way a line goes", () => {
  assert.deepEqual(lineDirs(["{school} مرحبا", "https://x.sd شكرا", "hello {video}"]), ["rtl", "rtl", "ltr"])
})

test("a line with no letters goes the way the line above goes", () => {
  assert.deepEqual(lineDirs(["السلام", "", "- ", "1. ", "English", ""]), ["rtl", "rtl", "rtl", "rtl", "ltr", "ltr"])
})

test("the lines before the first letter go the way the note goes", () => {
  assert.deepEqual(lineDirs(["", "", "مرحبا"]), ["rtl", "rtl", "rtl"])
  assert.deepEqual(lineDirs(["", "{school}"]), ["ltr", "ltr"])
})
