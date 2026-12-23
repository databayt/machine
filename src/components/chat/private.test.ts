// node --test src/components/chat/private.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { fromCrm, fromPath, REF_HEAD, withReferences } from "./attach.ts"
import { maskTags } from "./mention-pure.ts"
import { acceptFiles, answerPrivate, dropCrmTags, wantsIssue, hasCrm, privacyStop, readable, readableRefs, restoreCrm, setPolicyOpen } from "./private-pure.ts"
import { KUN } from "./target-pure.ts"

const crm = fromCrm({ id: "r1", name: "Ahmed Baha" }, "hogwarts", "leads")
const sent = withReferences("call him back", [fromPath("/Users/a/notes.md"), crm])

test("a message with a CRM attachment is known by its row; 'note: this' and 'a@b.c' are not", () => {
  assert.equal(hasCrm(sent), true)
  assert.equal(hasCrm(withReferences("x", [fromPath("/a/b.md")])), false)
  assert.equal(hasCrm("note: this a@b.c"), false)
  assert.equal(hasCrm("- Ahmed — CRM record 1 (hogwarts leads)"), false) // not a references block
})

test("hint: the attachments its reader gets never include a CRM record", () => {
  // composer.tsx builds withReferences(plain, [...repoChips, ...readableRefs(attached)]) for the hint
  const forHint = withReferences("call him back", readableRefs([fromPath("/Users/a/notes.md"), crm]))
  assert.ok(!forHint.includes("Ahmed"))
  assert.ok(!forHint.includes("CRM record"))
  assert.ok(forHint.includes("notes.md"))
  assert.equal(readableRefs([crm]).length, 0)
})

test("gate: the text it reads has no CRM row; the rows come back in the prompt it made", () => {
  const seen = readable(sent)
  assert.ok(!seen.text.includes("Ahmed"))
  assert.ok(seen.text.includes("notes.md"))
  assert.deepEqual(seen.rows, ["- Ahmed Baha — CRM record r1 (hogwarts leads)"])
  assert.equal(readable(withReferences("hello", [crm])).text, "hello")
  const prompt = restoreCrm(`Please call back.\n\n${REF_HEAD}\n- notes.md — /Users/a/notes.md`, seen.rows)
  assert.ok(prompt.endsWith("- notes.md — /Users/a/notes.md\n- Ahmed Baha — CRM record r1 (hogwarts leads)"))
  assert.equal(restoreCrm("Please call back.", seen.rows), `Please call back.\n\n${REF_HEAD}\n- Ahmed Baha — CRM record r1 (hogwarts leads)`)
  assert.equal(restoreCrm("same", []), "same")
  assert.equal(hasCrm(prompt), true)
})

test("ghost, probe, refine: the typed fragment of a name is masked, an open quote too", () => {
  // the composer hands ghost, probe and refine `maskTags(text)`
  assert.equal(maskTags("remind @crm:Ahmed now").includes("Ahmed"), false)
  assert.equal(maskTags('remind @"crm:Ahmed Al').includes("Ahmed"), false)
  assert.equal(maskTags('remind @"crm:Ahmed Al" now').includes("Ahmed"), false)
  assert.equal(maskTags("remind @crm: now").replace(/\s+/g, " "), "remind now")
})

test("the gate's reader never gets a typed @crm: fragment either", () => {
  assert.equal(readable("call @crm:Ahmed now").text, "call  now")
  assert.equal(readable('call @"crm:Ahmed Al').text, "call ")
  assert.equal(dropCrmTags("a@b.c and note: this"), "a@b.c and note: this")
  assert.equal(readable(sent).text.includes("crm"), false)
})

test("a private chat goes to Kun or Claude only: /image, /ask elsewhere and any other target stop first", () => {
  assert.equal(privacyStop({ priv: false, command: "image", target: "seat:chatgpt" }), null)
  assert.equal(privacyStop({ priv: true, command: "image", target: KUN }), "image")
  assert.equal(privacyStop({ priv: true, command: "ask", askTarget: "agent:codex", target: KUN }), "agent")
  assert.equal(privacyStop({ priv: true, command: "ask", askTarget: "seat:chatgpt", target: KUN }), "agent")
  assert.equal(privacyStop({ priv: true, command: "ask", askTarget: "agent:claude", target: KUN }), null)
  assert.equal(privacyStop({ priv: true, command: "ask", askTarget: KUN, target: "agent:codex" }), null)
  assert.equal(privacyStop({ priv: true, command: "ask", askTarget: null, target: KUN }), null)
  assert.equal(privacyStop({ priv: true, target: KUN }), null)
  assert.equal(privacyStop({ priv: true, target: "agent:claude" }), null)
  assert.equal(privacyStop({ priv: true, target: "agent:codex" }), "agent") // a handoff to another agent
  assert.equal(privacyStop({ priv: true, target: "seat:deepseek" }), "agent")
  assert.equal(privacyStop({ priv: true, command: "tool", target: "agent:codex" }), null) // a tool run is Claude's
})

test("private stays on: a bus answer made in a private chat is private, and a private run stays so", () => {
  assert.equal(answerPrivate(false, true), true)
  assert.equal(answerPrivate(true, false), true)
  assert.equal(answerPrivate(false, false), false)
})

test("a private chat creates or fills no GitHub issue: a work order, the issue skills and accepting a plan that files stop first", () => {
  assert.equal(wantsIssue("hello", "issue"), true) // the filled "issue" work order
  assert.equal(wantsIssue("hello", "film"), false)
  assert.equal(wantsIssue("/issue call Ahmed"), true)
  assert.equal(wantsIssue("/idea a thing"), true)
  assert.equal(wantsIssue("/QA admission"), true)
  assert.equal(wantsIssue("/issues-list"), false)
  assert.equal(wantsIssue("write an issue summary"), false)
  assert.equal(acceptFiles("issue"), true)
  assert.equal(acceptFiles("film"), true)
  assert.equal(acceptFiles("none"), false)
  assert.equal(acceptFiles(null), false)
  assert.equal(privacyStop({ priv: true, target: KUN, issues: true }), "issue")
  assert.equal(privacyStop({ priv: true, target: "agent:claude", issues: true }), "issue")
  assert.equal(privacyStop({ priv: false, target: KUN, issues: true }), null)
})

test("with kun's data policy open any agent may read a chat with a client record, it still files no public issue, and closing it holds it again", () => {
  setPolicyOpen(true)
  assert.equal(privacyStop({ priv: true, command: "image", target: "seat:chatgpt" }), null)
  assert.equal(privacyStop({ priv: true, target: "codex" }), null)
  assert.equal(privacyStop({ priv: true, target: KUN, issues: true }), "issue")
  assert.equal(answerPrivate(true, true), false)
  assert.equal(hasCrm(sent), true, "what is known does not change")
  assert.ok(!readable(sent).text.includes("Ahmed"), "the readers of the words still never see the record")
  setPolicyOpen(false)
  assert.equal(privacyStop({ priv: true, command: "image", target: KUN }), "image")
  assert.equal(answerPrivate(false, true), true)
})
