import assert from "node:assert/strict"
import { test } from "node:test"

import { cells, proseBlocks, proseSpans } from "./prose-pure.ts"

test("paragraphs, heads, bullets and steps as before", () => {
  assert.deepEqual(proseBlocks("# Head\na\nb\n\nc\n- x\n- y"), [
    { kind: "h", text: "Head" },
    { kind: "p", text: "a\nb" },
    { kind: "p", text: "c" },
    { kind: "ul", items: ["x", "y"] },
  ])
})

test("steps with blank lines between them keep counting, and a list that starts at 3 starts at 3", () => {
  assert.deepEqual(proseBlocks("1. a\n\n2. b\n   more"), [{ kind: "ol", items: ["a", "b\nmore"], start: 1 }])
  assert.deepEqual(proseBlocks("1. a\n\ntext\n\n3. c").at(-1), { kind: "ol", items: ["c"], start: 3 })
})

test("a table, its alignment, and a pipe inside code", () => {
  const [t] = proseBlocks("| a | b |\n| --- | ---: |\n| `x|y` | 2 |\n| only |\n\nafter")
  assert.deepEqual(t, { kind: "table", head: ["a", "b"], rows: [["`x|y`", "2"], ["only"]], align: ["start", "end"] })
  assert.deepEqual(cells("| a \\| b | c |"), ["a | b", "c"])
  assert.equal(proseBlocks("a | b\nnot a table")[0]!.kind, "p")
})

test("code keeps its lines, also while it is still being written", () => {
  assert.deepEqual(proseBlocks("```ts\n# not a head\n\n- no list\n```\nend"), [
    { kind: "code", lang: "ts", text: "# not a head\n\n- no list" },
    { kind: "p", text: "end" },
  ])
  assert.deepEqual(proseBlocks("```\nhalf"), [{ kind: "code", lang: "", text: "half" }])
})

test("spans: code wins over bold, only web links are links, and stars in text stay", () => {
  assert.deepEqual(proseSpans("a `**b**` **c** *d*"), [
    { kind: "text", text: "a " }, { kind: "code", text: "**b**" }, { kind: "text", text: " " }, { kind: "bold", text: "c" }, { kind: "text", text: " " }, { kind: "italic", text: "d" },
  ])
  assert.deepEqual(proseSpans("[k](https://x.y/a) https://z.w/b."), [
    { kind: "link", text: "k", href: "https://x.y/a" }, { kind: "text", text: " " }, { kind: "link", text: "https://z.w/b", href: "https://z.w/b" }, { kind: "text", text: "." },
  ])
  assert.deepEqual(proseSpans("[x](javascript:alert(1))"), [{ kind: "text", text: "[x](javascript:alert(1))" }])
  assert.deepEqual(proseSpans("2 * 3 * 4"), [{ kind: "text", text: "2 * 3 * 4" }])
})
