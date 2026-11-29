import assert from "node:assert/strict"
import { test } from "node:test"

import { blocks, guideText, inline, safeUrl } from "./guide-pure.ts"

test("inline spans: code, bold, http links; text stays", () => {
  assert.deepEqual(inline("run `gh auth login` then **sign in** via [docs](https://x.org/a)"), [
    { t: "text", v: "run " },
    { t: "code", v: "gh auth login" },
    { t: "text", v: " then " },
    { t: "bold", v: "sign in" },
    { t: "text", v: " via " },
    { t: "link", v: "docs", href: "https://x.org/a" },
  ])
  // A javascript: link is not a link.
  assert.deepEqual(inline("[x](javascript:alert(1))"), [{ t: "text", v: "[x](javascript:alert(1))" }])
})

test("blocks: paragraphs, lists, fenced code", () => {
  const md = "Open Settings.\nThen sign in.\n\n- one\n- two\n\n1. a\n2. b\n\n```\nls -la\n```\nDone"
  const b = blocks(md)
  assert.equal(b.length, 5)
  assert.deepEqual(b[0], { t: "p", i: [{ t: "text", v: "Open Settings. Then sign in." }] })
  assert.equal(b[1].t, "ul")
  assert.equal(b[2].t, "ol")
  assert.deepEqual(b[3], { t: "code", v: "ls -la" })
  assert.deepEqual(b[4], { t: "p", i: [{ t: "text", v: "Done" }] })
})

test("guideText falls back to the other language; safeUrl allows only http(s)", () => {
  assert.equal(guideText({ en: " hi ", ar: "" }, true), "hi")
  assert.equal(guideText({ en: "", ar: "" }, false), "")
  assert.equal(safeUrl("https://a.org/x"), "https://a.org/x")
  assert.equal(safeUrl("javascript:alert(1)"), null)
  assert.equal(safeUrl("https://a.org/ x"), null)
  assert.equal(safeUrl(null), null)
})
