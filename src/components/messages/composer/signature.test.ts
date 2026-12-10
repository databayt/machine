import assert from "node:assert/strict"
import { test } from "node:test"

import { escapeHtml, fixSeparator, fromLabel, signatureBlock, textToHtml, wantsSignature } from "./signature.ts"

test("textToHtml escapes and keeps one empty lead paragraph", () => {
  assert.equal(textToHtml(""), "<p></p>")
  assert.equal(textToHtml("\n\nhi <b>"), "<p></p><p>hi &lt;b&gt;</p>")
})

test("textToHtml turns the quoted original into a blockquote", () => {
  const html = textToHtml("\n\nSara wrote:\n> one\n> two")
  assert.equal(html, "<p></p><p>Sara wrote:</p><blockquote><p>one</p><p>two</p></blockquote>")
})

test("signature block and rules", () => {
  assert.equal(signatureBlock(null), "")
  assert.equal(signatureBlock({ signatureHtml: "", signatureText: "" }), "")
  assert.equal(signatureBlock({ signatureText: "Omar" }), '<div data-signature="true"><p>-- </p><p>Omar</p></div>')
  assert.match(signatureBlock({ signatureHtml: '<img src="x">' }), /<img/)
  assert.equal(wantsSignature({ useOnNew: true, useOnReply: false }, false), true)
  assert.equal(wantsSignature({ useOnNew: true, useOnReply: false }, true), false)
  assert.equal(fromLabel("Databayt", "hi@databayt.org"), "Databayt – hi@databayt.org")
  assert.equal(fromLabel("", "hi@databayt.org"), "hi@databayt.org")
  assert.equal(fixSeparator("a\n--\nb"), "a\n-- \nb")
  assert.equal(escapeHtml('a&"'), "a&amp;&quot;")
})
