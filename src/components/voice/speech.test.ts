import assert from "node:assert/strict"
import { test } from "node:test"

import { cleanForSpeech, firstSentences, spokenText } from "./speech.ts"

test("code, links and markdown are not read", () => {
  const md = "## Done\n\nRun `pnpm build` now, see [the docs](https://x.dev/a) or https://x.dev/b.\n```ts\nconst a = 1\n```\n- **bold** item"
  const out = cleanForSpeech(md)
  assert.ok(!out.includes("const"))
  assert.ok(!out.includes("http"))
  assert.ok(!out.includes("pnpm"))
  assert.ok(out.includes("the docs") && out.includes("bold item"))
  assert.ok(!/[*#`]/.test(out))
})

test("first two sentences only", () => {
  assert.equal(firstSentences("One. Two! Three? Four."), "One. Two!")
  assert.equal(firstSentences("Version 3.5 is out. Next one. Third."), "Version 3.5 is out. Next one.")
})

test("arabic question mark ends a sentence", () => {
  assert.equal(firstSentences("هل انتهى العمل؟ نعم انتهى. وبعد ذلك شيء آخر."), "هل انتهى العمل؟ نعم انتهى.")
})

test("capped at 300 chars on a word boundary", () => {
  const long = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ")
  const out = spokenText(long)
  assert.ok(out.length <= 300 && out.length > 150)
  assert.ok(!out.endsWith(" "))
  assert.ok(spokenText(`${"a".repeat(100)}. ${"b".repeat(250)}.`).length <= 300)
})

test("nothing readable gives an empty string", () => {
  assert.equal(spokenText("```js\nx\n```"), "")
  assert.equal(spokenText(""), "")
})
