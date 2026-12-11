// node --test src/components/chat/trigger.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { withReferences } from "./attach.ts"
import { buildLanes, type Lane } from "./command-pure.ts"
import { dollarContext, dollarMenu } from "./dollar-pure.ts"
import { filterIssues, hashContext, issueAttachment, issueRows } from "./issue-mention-pure.ts"
import type { SlashEntry } from "./keywords.ts"
import { isFileTag, mentionEntries, parseTags, scopeOf, insertTag, mentionContext } from "./mention-pure.ts"
import { isModelTag, modelMentions, modelRows } from "./model-mention-pure.ts"
import { nativeEntries, onClaudeLane } from "./native-pure.ts"
import { cleanPeers, filterSessions, isSessionTag, sessionAttachment, sessionLine, sessionRows, type Peer } from "./session-mention-pure.ts"
import { isolate } from "./command-parse.ts"
import { slashMenu } from "./command-menu.ts"

const skill = (name: string, group: 1 | 2 = 2): SlashEntry => ({ kind: "skill", id: `skill:${name}`, name, title: name, hint: `${name} skill`, keywords: [], group })
const entries: SlashEntry[] = [
  { kind: "command", id: "model", name: "model", title: "/model", hint: "", keywords: [], group: -1, command: "model" },
  { kind: "formula", id: "f1", name: "f1", title: "Hogwarts report", hint: "", keywords: [], group: 0 },
  skill("hogwarts", 1),
  skill("handover"),
  skill("deploy"),
]

// ---- 1. "$" ----

test("$ opens at a token start, on any line", () => {
  assert.deepEqual(dollarContext("$ho", 3), { start: 0, fragment: "ho" })
  assert.deepEqual(dollarContext("fix this\nthen $dep", 18), { start: 14, fragment: "dep" })
  assert.deepEqual(dollarContext("use $", 5), { start: 4, fragment: "" })
})

test("$ is not a menu inside a word, after another $, or with a space in it", () => {
  assert.equal(dollarContext("cost$5", 6), null)
  assert.equal(dollarContext("a $b c", 6), null)
  assert.equal(dollarContext("$$x", 3), null)
})

test("the $ menu lists skills only, in the order / shows them", () => {
  const m = dollarMenu("please $h", 9, entries)!
  assert.equal(m.kind, "dollar")
  assert.deepEqual(m.items.map((e) => e.name), ["hogwarts", "handover"])
  assert.ok(m.items.every((e) => e.kind === "skill"))
  assert.equal(dollarMenu("plain text", 10, entries), null)
  assert.equal(dollarMenu("$x", 2, undefined), null)
})

test("skills stay in the / menu, mid-line too", () => {
  const m = slashMenu("look at /han", 12, entries, null, undefined)!
  assert.deepEqual(m.items.map((e) => e.name), ["handover"])
})

// ---- 2. @model ----

const lane = (target: string, name: string, ids: string[]): Lane => ({ target, name, group: target === "kun" ? "kun" : "agent", models: ids.map((id) => ({ id, name: id.toUpperCase() })), freeText: false, efforts: [] })
const lanes: Lane[] = [lane("kun", "Kun", ["opus", "sonnet", "haiku"]), lane("agent:codex", "Codex", ["gpt-5", "fable-x"])]

test("the Models group lists what the picker lists, never Fable", () => {
  const m = modelMentions(lanes)
  assert.deepEqual(m.map((x) => x.word), ["opus", "sonnet", "haiku", "gpt-5"])
  assert.equal(m[0]!.lane, "Kun")
})

test("a private chat names Kun's models only", () => {
  assert.deepEqual(modelMentions(lanes, true).map((x) => x.word), ["opus", "sonnet", "haiku"])
})

test("a word picks models by id, label or lane", () => {
  const m = modelMentions(lanes)
  assert.deepEqual(modelRows(m, "op", false).map((e) => e.value), ["opus"])
  assert.deepEqual(modelRows(m, "codex", false).map((e) => e.value), ["gpt-5"])
  assert.equal(modelRows(m, "zzz", false).length, 0)
  assert.equal(modelRows(null, "op", false).length, 0)
  const r = modelRows(m, "opus", true)[0]!
  assert.equal(r.kind, "model")
  assert.equal(r.group, 9)
})

test("picking a model writes @opus and nothing else", () => {
  const ctx = mentionContext("ask @op", 7)!
  const r = insertTag("ask @op", ctx, 7, "opus", true)
  assert.equal(r.text, "ask @opus ")
})

test("a model tag is never looked up as a path", () => {
  const m = modelMentions(lanes)
  const tags = parseTags("ask @opus and @gpt-5 to review @~/machine/").map((t) => t.path)
  assert.deepEqual(tags.filter((p) => isFileTag(p) && !isModelTag(p, m)), ["~/machine/"])
  assert.ok(isModelTag("Sonnet"))
})

test("the @ menu shows the Models group beside files", () => {
  const rows = mentionEntries({ fragment: "son", files: [], assets: null, isAr: false, models: modelMentions(lanes) })
  assert.deepEqual(rows.filter((e) => e.kind === "model").map((e) => e.value), ["sonnet"])
})

// ---- 3. @session ----

const peers: Peer[] = [
  { id: "a1", title: "Fix the invoice — table", lane: "claude", repo: "hogwarts", live: false, updatedAt: 10, transcript: "/Users/x/.claude/a1.jsonl" },
  { id: "b2", title: "Mkan listing copy", lane: "claude", repo: "mkan", live: true, updatedAt: 5, transcript: null },
  { id: "c3", title: "Own chat", lane: "claude", repo: null, live: false, updatedAt: 99, transcript: null },
]

test("sessions: live first, then newest; the chat's own is left out", () => {
  assert.deepEqual(filterSessions(peers, "", "c3").map((p) => p.id), ["b2", "a1"])
  assert.deepEqual(filterSessions(peers, "invoice", null).map((p) => p.id), ["a1"])
  assert.deepEqual(filterSessions(peers, "mkan", null).map((p) => p.id), ["b2"])
  assert.deepEqual(filterSessions(null, "x", null), [])
})

test("a missing command or a bad answer hides the group", () => {
  assert.equal(cleanPeers(undefined), null)
  assert.equal(cleanPeers("nope"), null)
  assert.deepEqual(cleanPeers([{ id: "", title: "x" }, { id: "z", title: "Z" }])!.map((p) => p.id), ["z"])
  const rows = mentionEntries({ fragment: "inv", files: [], assets: null, isAr: false, sessions: null })
  assert.ok(!rows.some((e) => e.kind === "session"))
})

test("the session rows and the session: scope", () => {
  const rows = mentionEntries({ fragment: "session:", files: null, assets: null, isAr: false, sessions: peers, ownSession: "c3" })
  assert.deepEqual(rows.map((e) => e.id), ["b2", "a1"])
  assert.equal(rows[0]!.group, 10)
  assert.equal(scopeOf("session:inv")?.kind, "session")
  assert.equal(isFileTag("session:a1"), false)
  assert.ok(isSessionTag("session:a1"))
  assert.equal(sessionRows([peers[1]!], true)[0]!.hint, "جارية · claude · mkan")
})

test("a picked session cites the tag and how to read it, never the transcript", () => {
  const a = sessionAttachment(peers[0]!)
  assert.equal(a.kind, "session")
  assert.equal(a.key, "session:a1")
  assert.equal(a.title, "Fix the invoice - table")
  assert.equal(a.ref, "@session:a1 (session Fix the invoice - table: read it with the sessions tool or the transcript /Users/x/.claude/a1.jsonl)")
  assert.equal(sessionLine(peers[1]!), "(session Mkan listing copy: read it with the sessions tool)")
  const sent = withReferences("compare with that", [a])
  assert.ok(sent.includes("@session:a1"))
  assert.ok(!sent.includes("Own chat"))
})

// ---- 4. # ----

const issues = [
  { repo: "machine", number: 162, title: "T3 pick 15: composer controls", url: "https://github.com/databayt/machine/issues/162", updatedAt: "2026-12-10" },
  { repo: "machine", number: 16, title: "Sidebar tree", url: "https://github.com/databayt/machine/issues/16", updatedAt: "2026-12-01" },
  { repo: "machine", number: 201, title: "Queue the composer messages", url: "https://github.com/databayt/machine/issues/201", updatedAt: "2026-12-11" },
]

test("# opens at a token start or after a bracket", () => {
  assert.deepEqual(hashContext("see #16", 7), { start: 4, fragment: "16" })
  assert.deepEqual(hashContext("(#", 2), { start: 1, fragment: "" })
  assert.equal(hashContext("a#b", 3), null)
  assert.equal(hashContext("#12 done", 8), null)
})

test("digits match by number, exact first; words search the titles", () => {
  assert.deepEqual(filterIssues(issues, "16").map((i) => i.number), [16, 162])
  assert.deepEqual(filterIssues(issues, "20").map((i) => i.number), [201])
  assert.deepEqual(filterIssues(issues, "composer").map((i) => i.number), [201, 162])
  assert.deepEqual(filterIssues(issues, "composer controls").map((i) => i.number), [162])
  assert.deepEqual(filterIssues(issues, "").map((i) => i.number), [201, 162, 16])
  assert.deepEqual(filterIssues(null, "x"), [])
})

test("a picked issue writes #123 and carries its address as a chip", () => {
  const row = issueRows([issues[0]!])[0]!
  assert.equal(row.value, "#162")
  assert.equal(row.group, 11)
  assert.equal(row.hint, isolate("#162"))
  const a = issueAttachment(issues[0]!)
  assert.equal(a.kind, "link")
  assert.equal(a.ref, "https://github.com/databayt/machine/issues/162")
  assert.equal(a.title, "#162 T3 pick 15: composer controls")
})

// ---- 7. native commands ----

test("/goal, /compact and /clear are offered on the Claude lane only", () => {
  assert.deepEqual(nativeEntries(false, "kun").map((e) => e.name), ["goal", "compact", "clear"])
  assert.equal(nativeEntries(false, "agent:claude").length, 3)
  assert.equal(nativeEntries(false, "agent:codex").length, 0)
  assert.equal(nativeEntries(false, "seat:chatgpt").length, 0)
  assert.ok(onClaudeLane(undefined))
})

test("a native row sends now when it needs nothing more; /goal waits for its condition", () => {
  const by = Object.fromEntries(nativeEntries(false, "kun").map((e) => [e.name, e]))
  assert.equal(by.clear!.complete, true)
  assert.equal(by.compact!.complete, true)
  assert.equal(by.goal!.complete, false)
  assert.equal(by.goal!.kind, "command")
  assert.equal(by.goal!.group, -1)
})

test("native rows sit with the commands: at the message start only, filtered by name", () => {
  const all = [...entries, ...nativeEntries(false, "kun")]
  // A name that starts with the word comes first; the others fit by their description.
  assert.equal(slashMenu("/co", 3, all, null, undefined)!.items[0]!.name, "compact")
  assert.deepEqual(slashMenu("/comp", 5, all, null, undefined)!.items.map((e) => e.name), ["compact"])
  assert.ok(!slashMenu("then /clear", 11, all, null, undefined)!.items.some((e) => e.name === "clear"))
  assert.equal(slashMenu("/clear", 6, all, null, undefined)!.exact, true)
})
