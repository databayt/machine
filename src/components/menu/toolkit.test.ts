// node --test (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import { parseToolkit, stripDeptPrefix, stripToolkit } from "./toolkit.ts"

const block = (json: string) => `## Outcome\nx\n\n## Toolkit\n- a\n<!-- kun-toolkit: ${json} -->\n<!-- kun: task=1; formula=f -->`

test("a well-formed block gives its items", () => {
  const items = parseToolkit(
    block(
      JSON.stringify([
        { id: "sales.repo.twenty", kind: "repo", title: "Twenty CRM", url: "https://github.com/twentyhq/twenty", why: "the pipeline" },
        { id: "sales.keyword.funnel", kind: "keyword", title: "funnel", keyword: "funnel", why: "w" },
        { id: "x.p", kind: "prompt", title: "Follow up", prompt: "Write to {name}", why: "" },
      ]),
    ),
  )
  assert.deepEqual(items.map((i) => i.kind), ["repo", "keyword", "prompt"])
  assert.equal(items[0].url, "https://github.com/twentyhq/twenty")
})

test("bad JSON, a non-array, a missing block or a non-string body is an empty list", () => {
  assert.deepEqual(parseToolkit(block("{not json")), [])
  assert.deepEqual(parseToolkit(block('{"kind":"repo"}')), [])
  assert.deepEqual(parseToolkit("## Toolkit\n- nothing hidden"), [])
  assert.deepEqual(parseToolkit(undefined), [])
  assert.deepEqual(parseToolkit(null), [])
})

test("items missing what their kind needs, or of an unknown kind, are dropped; non-http urls never survive", () => {
  const items = parseToolkit(
    block(
      JSON.stringify([
        null,
        "x",
        { kind: "repo", title: "no url", why: "" },
        { kind: "repo", title: "js", url: "javascript:alert(1)", why: "" },
        { kind: "gizmo", title: "?", why: "" },
        { kind: "keyword", title: "no keyword", why: "" },
        { kind: "metric", title: "Wave replies", why: "count" },
        { kind: "person", title: "Nashwa", why: "owns it" },
      ]),
    ),
  )
  assert.deepEqual(items.map((i) => i.title), ["Wave replies", "Nashwa"])
})

test("the section and both hidden comments are removed from the body", () => {
  const body = `**Sales** — Sprint\n\n## Outcome\nGo\n\n## Toolkit\n- **A** (repo)\n<!-- kun-toolkit: [] -->\n\n## Acceptance\n- [ ] done\n<!-- kun: task=1 -->`
  const out = stripToolkit(body)
  assert.ok(!out.includes("Toolkit") && !out.includes("kun:") && !out.includes("<!--"))
  assert.ok(out.includes("## Outcome") && out.includes("## Acceptance") && out.includes("- [ ] done"))
  assert.equal(stripToolkit("plain"), "plain")
  assert.equal(stripToolkit("## Toolkit\n- x"), "")
})

test("only a leading department prefix is stripped", () => {
  assert.equal(stripDeptPrefix("Sales: Send wave 1"), "Send wave 1")
  assert.equal(stripDeptPrefix("video: cut the reel"), "cut the reel")
  assert.equal(stripDeptPrefix("RND: price check"), "price check")
  assert.equal(stripDeptPrefix("Technology: Accepted reports only"), "Accepted reports only")
  assert.equal(stripDeptPrefix("Fix: the thing"), "Fix: the thing")
  assert.equal(stripDeptPrefix("Send wave 1 to Sales: now"), "Send wave 1 to Sales: now")
})
