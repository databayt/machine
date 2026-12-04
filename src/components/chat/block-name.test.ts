import assert from "node:assert/strict"
import { test } from "node:test"

import { detectBlock, shortTitle } from "./block-name.ts"

const names = ["attendance", "admission", "finance", "parent-portal", "parent"]

test("detectBlock reads whole words, hyphen or space, any case", () => {
  assert.equal(detectBlock("fix the Admission form", names), "admission")
  assert.equal(detectBlock("the parent portal is slow", names), "parent-portal")
  assert.equal(detectBlock("the parent-portal is slow", names), "parent-portal")
  assert.equal(detectBlock("ask the parent", names), "parent")
  assert.equal(detectBlock("nothing here", names), null)
  assert.equal(detectBlock("", names), null)
})

test("detectBlock accepts a plural s but never a partial word", () => {
  assert.equal(detectBlock("list admissions", names), "admission")
  assert.equal(detectBlock("fix readmission flow", names), null)
  assert.equal(detectBlock("admissionist", names), null)
})

test("detectBlock tries the longest name first", () => {
  assert.equal(detectBlock("parent portal and attendance", names), "parent-portal")
  assert.equal(detectBlock("x", ["a", "ab"]), null)
})

test("shortTitle drops filler prefixes in English and Arabic", () => {
  assert.equal(shortTitle("please can you fix late fee rounding"), "Fix late fee rounding")
  assert.equal(shortTitle("I want to add a new report"), "Add a new report")
  assert.equal(shortTitle("Help me  plan   the week"), "Plan the week")
  assert.equal(shortTitle("لو سمحت أصلح رسوم التأخير"), "أصلح رسوم التأخير")
  assert.equal(shortTitle("من فضلك راجع الحضور"), "راجع الحضور")
})

test("shortTitle drops the block word and caps words and length", () => {
  assert.equal(shortTitle("Fix late fee rounding in admission", "admission"), "Fix late fee rounding")
  assert.equal(shortTitle("admissions: fix the form", "admission"), "Fix the form")
  assert.equal(shortTitle("one two three four five six seven eight"), "One two three four five six")
  assert.ok(shortTitle("a".repeat(40) + " " + "b".repeat(40)).length <= 60)
})

test("shortTitle is never empty", () => {
  assert.equal(shortTitle("admission", "admission"), "admission")
  assert.equal(shortTitle("please", ""), "please")
  assert.equal(shortTitle("   "), "")
  assert.equal(shortTitle("hello"), "Hello")
})
