// node --test (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import { collectKit } from "./issue-kit.ts"
import type { ToolkitItem } from "./toolkit.ts"
import type { Workflow } from "./workflow-card.tsx"

const wf = (title: string, description: string): Workflow => ({ key: title, category: "x", title, description, href: `/${title}`, howHref: "/" })
const base = { title: "Arabic RTL layout broken on mobile", labels: ["bug"], body: "", repo: "mkan", number: 5 }
const run = (over: Partial<Parameters<typeof collectKit>[0]> = {}) =>
  collectKit({ issue: base, toolkit: [], workflows: [], keywords: [], ...over })

test("a curated toolkit item outranks a weak keyword", () => {
  const toolkit: ToolkitItem[] = [{ id: "t1", kind: "doc", title: "RTL guide", why: "Layout in Arabic", url: "https://example.com/rtl" }]
  const out = run({ toolkit, keywords: ["lang"] })
  assert.equal(out[0].id, "t1")
  assert.ok(out[0].score > (out.find((x) => x.keyword === "lang")?.score ?? 0))
})

test("attachments are picked up, pictures marked", () => {
  const body = "See ![shot](https://github.com/user-attachments/assets/abc) and https://github.com/user-attachments/files/9/spec.pdf and https://example.com/page."
  const out = run({ issue: { ...base, body } })
  const a = out.filter((x) => x.kind === "attachment")
  assert.equal(a.length, 2)
  assert.equal(a.find((x) => x.title === "shot")?.image, true)
  assert.ok(!a.find((x) => x.url?.endsWith("spec.pdf"))?.image)
  assert.ok(out.some((x) => x.kind === "link" && x.url === "https://example.com/page"))
})

test("the issue itself is not offered, others are", () => {
  const out = run({ issue: { ...base, body: "Same as #5, see #7 and databayt/kun#9 and databayt/mkan#5" } })
  const ids = out.filter((x) => x.kind === "issue").map((x) => x.title).sort()
  assert.deepEqual(ids, ["kun#9", "mkan#7"])
  assert.equal(out.find((x) => x.title === "mkan#7")?.url, "https://github.com/databayt/mkan/issues/7")
})

test("the repo and its README come with the repo", () => {
  const out = run()
  assert.ok(out.some((x) => x.kind === "repo" && x.url === "https://github.com/databayt/mkan"))
  assert.ok(out.some((x) => x.kind === "readme" && x.url === "https://github.com/databayt/mkan#readme"))
})

test("duplicates collapse by url, and by keyword", () => {
  const toolkit: ToolkitItem[] = [
    { id: "t1", kind: "repo", title: "mkan", why: "", url: "https://github.com/databayt/mkan" },
    { id: "t2", kind: "keyword", title: "lang", why: "", keyword: "lang" },
  ]
  const out = run({ toolkit, keywords: ["LANG", "responsive"] })
  assert.equal(out.filter((x) => x.url === "https://github.com/databayt/mkan").length, 1)
  assert.equal(out.filter((x) => (x.keyword ?? "").toLowerCase() === "lang").length, 1)
  assert.equal(out.find((x) => x.url === "https://github.com/databayt/mkan")?.id, "t1")
})

test("toolkit urls are not counted again from the body", () => {
  const body = "Fix it.\n\n## Toolkit\n- https://example.com/kit\n\n<!-- kun-toolkit: [] -->"
  const out = run({ issue: { ...base, body } })
  assert.ok(!out.some((x) => x.url === "https://example.com/kit"))
})

test("at most 6", () => {
  const body = Array.from({ length: 12 }, (_, i) => `https://example.com/p${i} #${20 + i}`).join("\n")
  const out = run({ issue: { ...base, body } })
  assert.ok(out.length <= 6)
})

test("keywords, workflows and blocks that match nothing are left out", () => {
  const out = run({ keywords: ["scrap", "funnel"], workflows: [wf("Edit video", "Cut a reel")], blocks: [{ repo: "mkan", block: "payments" }] })
  assert.ok(!out.some((x) => ["keyword", "workflow", "block"].includes(x.kind)))
})

test("a matching workflow, keyword and own-repo block qualify", () => {
  const out = run({
    workflows: [wf("Translate the interface", "Arabic and English dictionaries, RTL layout")],
    blocks: [{ repo: "mkan", block: "layout" }],
  })
  assert.ok(out.some((x) => x.kind === "workflow" && x.href === "/Translate the interface"))
  assert.ok(out.some((x) => x.kind === "block" && x.keyword === "layout"))
  const kw = run({ keywords: ["responsive"] })
  assert.ok(kw.some((x) => x.kind === "keyword" && x.keyword === "responsive"))
})

test("only http(s) addresses survive", () => {
  const toolkit: ToolkitItem[] = [{ id: "t1", kind: "doc", title: "x", why: "", url: "javascript:alert(1)" }]
  const out = run({ toolkit, issue: { ...base, body: "[a](ftp://x/y) file:///etc/passwd" } })
  assert.ok(out.every((x) => !x.url || /^https?:\/\//.test(x.url)))
})
