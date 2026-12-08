// node --test src/components/chat/home-ctx.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY_VOCAB } from "../gate/pure.ts"
import { fixWord } from "../gate/spell.ts"
import { buildKnown, detectSources, openHref, poolItems, sameList, sprintWords, targetCtx, typedTerms } from "./home-ctx.ts"

const inputs = {
  catalog: [{ id: "skill:deploy", name: "deploy" }, { id: "skill:secret", name: "secret" }, { id: "agent:react", name: "react" }],
  hidden: ["skill:secret"],
  repos: [{ name: "hogwarts" }, { name: "kun", word: "kun" }],
  blocks: [{ name: "admission" }],
  depts: [{ name: "tech", title: "Tech", title_ar: "التقنية", subs: [{ name: "web", title: "Web", title_ar: null }] }],
  people: ["abdout"],
  vocab: { ...EMPTY_VOCAB, hotwords: ["balqalam"], dictionary: { hogwart: "hogwarts" } },
}

test("targetCtx", () => {
  assert.deepEqual(targetCtx("kun"), { kind: "kun", id: "kun" })
  assert.deepEqual(targetCtx("agent:codex"), { kind: "driver", id: "codex" })
  assert.deepEqual(targetCtx("seat:chatgpt"), { kind: "seat", id: "chatgpt" })
  assert.deepEqual(targetCtx("???"), { kind: "kun", id: "kun" })
})

test("detectSources leaves out hidden skills and keeps every kind", () => {
  const d = detectSources(inputs)
  assert.deepEqual(d.skills, ["deploy"])
  assert.deepEqual(d.repos, ["hogwarts", "kun"])
  assert.deepEqual(d.blocks, ["admission"])
  assert.ok(d.subs?.includes("web"))
  assert.ok(d.depts?.includes("التقنية"))
})

test("typedTerms: the terms the text names, once each", () => {
  const d = detectSources(inputs)
  assert.deepEqual(typedTerms("deploy hogwarts admission, then hogwarts again", d), ["hogwarts", "admission", "deploy"].sort((a, b) => "deploy hogwarts admission".indexOf(a) - "deploy hogwarts admission".indexOf(b)))
  assert.deepEqual(typedTerms("   ", d), [])
})

test("buildKnown: never corrects a known name, fixes a near one", () => {
  const known = buildKnown(inputs)
  assert.equal(fixWord("hogwarts", inputs.vocab, known), null)
  assert.equal(fixWord("abdout", inputs.vocab, known), null)
  assert.equal(fixWord("hogwrts", inputs.vocab, known)?.to, "hogwarts")
  assert.equal(fixWord("balqalam", inputs.vocab, known), null)
})

test("poolItems: this department's repeated prompts", () => {
  const list = [
    { text: "weekly report", kind: "prompt" as const, dept: "tech", count: 5, last: "2026-12-01T00:00:00Z" },
    { text: "once", kind: "prompt" as const, dept: "tech", count: 1, last: "" },
    { text: "other dept", kind: "prompt" as const, dept: "sales", count: 9, last: "" },
    { text: "a gram", kind: "gram" as const, dept: "tech", count: 9, last: "" },
  ]
  const out = poolItems(list, "tech")
  assert.equal(out.length, 1)
  assert.equal(out[0]!.text, "weekly report")
  assert.equal(out[0]!.lastMs, Date.parse("2026-12-01T00:00:00Z"))
})

test("sameList", () => {
  assert.equal(sameList(["a", "b"], ["a", "b"]), true)
  assert.equal(sameList(["a"], ["a", "b"]), false)
})

test("openHref keeps to in-app paths", () => {
  assert.equal(openHref("ar", "/sales"), "/ar/sales/")
  assert.equal(openHref("en", "/sales/"), "/en/sales/")
  assert.equal(openHref("en", "/"), "/en/")
  assert.equal(openHref("en", "https://evil.example"), null)
  assert.equal(openHref("en", "//evil.example"), null)
  assert.equal(openHref("en", "/a/../b"), null)
  assert.equal(openHref("en", "sales"), null)
  assert.equal(openHref("en", null), null)
})

test("dictation knows the sprint's task titles, but a private task's title never reaches it", () => {
  const tasks = [
    { title: "Quarterlyreview", private: false },
    { title: "Zeppelinquote", private: true },
    { title: "Mysteryitem" },
    { title: "  ", private: false },
  ]
  assert.deepEqual(sprintWords(tasks), ["Quarterlyreview"])
  assert.deepEqual(sprintWords(null), [])
  const known = buildKnown({ ...inputs, sprintTitles: sprintWords(tasks) })
  assert.equal(fixWord("quarterlyreview", inputs.vocab, known), null, "a public title is a known word")
  assert.equal(known.has("zeppelinquote"), false)
  assert.equal(known.has("mysteryitem"), false)
  assert.equal(known.has("quarterlyreview"), true)
  // A real multi-word title adds its words as everyday terms: near misses of ordinary words are not "corrected" into them.
  const real = buildKnown({ ...inputs, sprintTitles: ["Quotes for the schools in their free month"] })
  for (const w of ["school", "lost", "them", "form", "month", "there", "freed"]) assert.equal(fixWord(w, inputs.vocab, real), null, w)
  const ar = buildKnown({ ...inputs, sprintTitles: ["متابعة المدارس في الشهر المجاني"] })
  for (const w of ["المدرسة", "الشهور", "متابعه"]) assert.equal(fixWord(w, inputs.vocab, ar)?.to === "المدارس" || fixWord(w, inputs.vocab, ar)?.to === "متابعة" ? w : null, null, w)
})
