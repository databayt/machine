// node --test src/components/contacts/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { splitAddresses } from "../messages/pure.ts"
import { alreadyListed, errorCode, errorText, filterContacts, replaceToken, sortContacts, stepIndex, tokenAt } from "./pure.ts"
import type { Contact } from "./types.ts"

test("tokenAt finds the address the caret is in or just after", () => {
  const line = "ada@x.example, gra"
  assert.deepEqual(tokenAt(line, line.length), { start: 15, end: 18, text: "gra" })
  assert.equal(tokenAt(line, 3).text, "ada@x.example")
  assert.equal(tokenAt(line, 0).text, "ada@x.example")
  // Right after the separator the token is empty, and sits at the caret.
  assert.deepEqual(tokenAt(line, 14), { start: 14, end: 14, text: "" })
  assert.deepEqual(tokenAt("", 0), { start: 0, end: 0, text: "" })
  // A caret past the end is the end.
  assert.equal(tokenAt("abc", 99).text, "abc")
})

test("tokenAt cuts at the same separators splitAddresses does, Arabic ones too", () => {
  for (const sep of [",", ";", " ", "،", "؛", "\t"]) {
    const line = `a@x.example${sep}بها`
    assert.equal(tokenAt(line, line.length).text, "بها", JSON.stringify(sep))
    assert.equal(splitAddresses(line).length, 2)
  }
})

test("replaceToken swaps the token for a bare address and keeps what follows", () => {
  const a = replaceToken("ada@x.example, gra", 18, "grace@navy.example")
  assert.equal(a.line, "ada@x.example, grace@navy.example, ")
  assert.equal(a.caret, a.line.length)
  // In the middle: the rest of the line stays, no comma is added.
  const b = replaceToken("gra, ada@x.example", 2, "grace@navy.example")
  assert.equal(b.line, "grace@navy.example, ada@x.example")
  assert.equal(b.caret, "grace@navy.example".length)
  // Whatever it makes, splitAddresses reads back exactly the addresses.
  assert.deepEqual(splitAddresses(a.line), ["ada@x.example", "grace@navy.example"])
  assert.deepEqual(splitAddresses(b.line), ["grace@navy.example", "ada@x.example"])
  // An empty line.
  assert.deepEqual(replaceToken("", 0, "a@b.example"), { line: "a@b.example, ", caret: 13 })
})

test("alreadyListed ignores case", () => {
  assert.equal(alreadyListed("Ada@X.example, b@y.example", "ada@x.example"), true)
  assert.equal(alreadyListed("ada@x.example", "ada@x.example.org"), false)
})

test("stepIndex wraps and starts from the ends", () => {
  assert.equal(stepIndex(-1, 3, 1), 0)
  assert.equal(stepIndex(-1, 3, -1), 2)
  assert.equal(stepIndex(2, 3, 1), 0)
  assert.equal(stepIndex(0, 3, -1), 2)
  assert.equal(stepIndex(0, 0, 1), -1)
})

test("errors are stable codes with words in both languages", () => {
  assert.equal(errorCode("forbidden"), "forbidden")
  assert.equal(errorCode(new Error("invalid")), "invalid")
  assert.equal(errorCode("surprise"), "failed")
  assert.equal(errorCode(undefined), "failed")
  const t = errorText("not_connected")
  assert.ok(t.en.length > 0 && t.ar.length > 0)
  assert.equal(errorText("nope"), errorText("failed"))
})

const person = (name: string, emails: string[], org: string | null = null): Contact => ({ uid: name, name, emails, org, book: "/b/", mailbox: "hi@x.example" })

test("filterContacts matches name, any email and organisation, ignoring case and accents", () => {
  const list = [person("Zoë Adler", ["zoe@a.example"], "Acme"), person("Omar", ["omar@b.example", "o2@c.example"]), person("سمية", ["s@d.example"])]
  assert.equal(filterContacts(list, "").length, 3)
  assert.equal(filterContacts(list, "  ").length, 3)
  assert.deepEqual(filterContacts(list, "ZOE").map((c) => c.name), ["Zoë Adler"])
  assert.deepEqual(filterContacts(list, "c.example").map((c) => c.name), ["Omar"])
  assert.deepEqual(filterContacts(list, "acme").map((c) => c.name), ["Zoë Adler"])
  assert.deepEqual(filterContacts(list, "سمية").map((c) => c.name), ["سمية"])
  assert.deepEqual(filterContacts(list, "nobody"), [])
})

test("sortContacts orders by name, nameless last, and does not mutate", () => {
  const list = [person("bob", ["b@x.example"]), person("", ["a@x.example"]), person("Alice", ["a2@x.example"])]
  assert.deepEqual(sortContacts(list, "en").map((c) => c.name), ["Alice", "bob", ""])
  assert.equal(list[0]!.name, "bob")
  assert.deepEqual(sortContacts([person("ب", []), person("أ", [])], "ar").map((c) => c.name), ["أ", "ب"])
})

import { contactId, contactLabel, countText, findContact, groupContacts, initialOf } from "./pure.ts"

const mk = (uid: string, name: string, ...emails: string[]): Contact => ({ uid, name, emails, org: null, book: "b", mailbox: "hi@x.example" })

test("findContact matches uid, then any email", () => {
  const list = [mk("u1", "Ada", "ada@x.example", "a2@x.example"), mk("u2", "Bo", "bo@x.example")]
  assert.equal(findContact(list, "u2")?.name, "Bo")
  assert.equal(findContact(list, "A2@X.example")?.name, "Ada")
  assert.equal(findContact(list, "nope"), null)
  assert.equal(findContact(list, null), null)
  assert.equal(contactId(list[0]!), "u1")
})

test("initialOf and contactLabel", () => {
  assert.equal(initialOf("ada"), "A")
  assert.equal(initialOf("أحمد"), "أ")
  assert.equal(initialOf("9lives"), "#")
  assert.equal(initialOf(""), "#")
  assert.equal(contactLabel(mk("u", " ", "z@x.example")), "z@x.example")
})

test("groupContacts cuts a sorted list by initial", () => {
  const g = groupContacts([mk("1", "Ada"), mk("2", "alan"), mk("3", "Bo"), mk("4", "", "9@x.example")])
  assert.deepEqual(g.map((x) => [x.letter, x.items.length]), [["A", 2], ["B", 1], ["#", 1]])
})

test("countText", () => {
  assert.equal(countText(1, "en"), "1 contact")
  assert.equal(countText(3, "en"), "3 contacts")
  assert.equal(countText(3, "ar"), "3 جهة اتصال")
})
