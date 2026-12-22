// node --test src/components/sales/opening-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { lineProblem, MAX_LINE } from "./opening-pure.ts"

// opening_test.rs runs the same cases.
const CASES: [string, ReturnType<typeof lineProblem>][] = [
  ["", null],
  ["   ", null],
  ["Your science fair was lovely.", null],
  ["مبروك على معرض العلوم", null],
  ["  padded  ", null],
  ["two\nlines", "lines"],
  ["x".repeat(MAX_LINE), null],
  ["x".repeat(MAX_LINE + 1), "long"],
  ["😀".repeat(80), null],
  ["😀".repeat(81), "long"],
  ["see https://x", "link"],
  ["WWW.example", "link"],
  ["visit example.SA today", "link"],
  ["example.community", null],
  ["hello {school}", "blank"],
  ["only 5 sar", "price"],
  ["5$", "price"],
  ["بـSAR", "price"],
  ["Sarah and the usda", null],
  ["بخمسة ريال", "price"],
]

test("the line rules", () => {
  for (const [text, want] of CASES) assert.equal(lineProblem(text), want, JSON.stringify(text))
})
