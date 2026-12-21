import assert from "node:assert/strict"
import { test } from "node:test"

import { whyWords } from "./out-why.ts"

test("the clock's reasons read in Arabic, with their numbers", () => {
  assert.equal(whyWords("daily cap reached (3/3)", true), "اكتمل الحد اليومي (3 من 3)")
  assert.equal(whyWords("quiet hours (18:00–08:00 Africa/Khartoum)", true), "ساعات الهدوء (من 18:00 إلى 08:00)")
  assert.match(whyWords("2 bounces in the last 20: look before more go out", true), /راجع/)
  assert.match(whyWords("the funnel is paused on this Mac", true), /موقوف/)
})

test("English, and a reason nobody translated, stay as they came", () => {
  assert.equal(whyWords("daily cap reached (3/3)", false), "daily cap reached (3/3)")
  assert.equal(whyWords("something new", true), "something new")
})
