// node --test src/components/front/door.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { type DoorReply, type DoorState, type DoorTalk, type DoorTurn, agreed, askedOf, decide, heldOf, lineWords, plansOnly, saidOf, saneTalk, thread, wordsOf } from "./door-pure.ts"
import { isFresh } from "./flow.ts"

const talk = (o: Partial<DoorTalk>): DoorReply => ({ ok: true, ms: 9, talk: { next: "ask", say: "Sure.", goal: "Make a video", dept: "video", facts: ["for schools"], question: "Who is it for?", options: ["Owners", "Parents"], ...o } })
const held: DoorState = { goal: "Make a video", facts: ["for schools"], dept: "video", question: "Who is it for?", ms: 1 }
const user = (text: string, o: Partial<DoorTurn> = {}): DoorTurn => ({ role: "user", text, front: "answer", ...o })
const kun = (text: string, door?: DoorState): DoorTurn => ({ role: "assistant", text, front: "answer", door })
const chat: DoorTurn[] = [user("I want a video"), kun("Happy to.", held), user("Owners", { answers: [{ question: "Who is it for?", answer: "Owners" }] })]

test("a door conversation keeps the next message a first message", () => {
  assert.equal(isFresh(chat, null), true)
})

test("kun reads the question as its own words and the pressed answer as the person's", () => {
  assert.deepEqual(saidOf(chat), [
    { who: "person", text: "I want a video" },
    { who: "kun", text: "Happy to.\nWho is it for?" },
    { who: "person", text: "Owners" },
  ])
  assert.equal(askedOf(chat), 1)
  assert.equal(heldOf(chat), held)
  assert.deepEqual(wordsOf(chat), ["I want a video", "Who is it for? Owners"])
})

test("commands, and what came before an opened plan, are not part of the conversation", () => {
  const all = [...chat, { ...kun("", held), front: "split" }, user("/status", { command: true }), user("now a poster")]
  assert.deepEqual(thread(all).map((m) => m.text), ["now a poster"])
  assert.equal(askedOf(all), 0)
  assert.equal(heldOf(all), null)
})

test("a failure never loses the words: the first goes on as today, a later one starts from what is known", () => {
  assert.deepEqual(decide({ ok: false, reason: "offline", ms: 0 }, null, 0), { kind: "pass", skip: false })
  assert.deepEqual(decide({ ok: false, reason: "timeout", ms: 0 }, null, 0), { kind: "pass", skip: true })
  assert.deepEqual(decide({ ok: false, reason: "capped", ms: 0 }, held, 1), { kind: "go", state: held })
})

test("a small clear request runs as it is; after a question it starts from the agreed text", () => {
  assert.deepEqual(decide(talk({ next: "run" }), null, 0), { kind: "pass", skip: true, small: true })
  assert.equal(decide(talk({ next: "run" }), held, 1).kind, "go")
})

test("three questions at most, then it goes", () => {
  assert.equal(decide(talk({}), held, 2).kind, "say")
  assert.equal(decide(talk({}), held, 3).kind, "go")
  assert.equal(decide(talk({ question: "" }), null, 0).kind, "go")
})

test("small talk in the middle keeps the goal", () => {
  const n = decide(talk({ next: "chat", goal: "", facts: [] }), held, 1)
  assert.equal(n.kind === "say" && n.state.goal, "Make a video")
  assert.equal(n.kind === "say" && n.state.question, "")
})

test("ready with no goal is never an empty request", () => {
  assert.deepEqual(decide(talk({ next: "ready", goal: "" }), null, 0), { kind: "pass", skip: true })
  assert.deepEqual(decide(talk({ next: "ready", goal: "" }), held, 1), { kind: "go", state: held })
})

test("the agreed text is in the person's language and keeps their words", () => {
  assert.equal(agreed(held, wordsOf(chat)), "Make a video\n\nDetails:\n- for schools\n\nIn my own words:\n- I want a video\n- Who is it for? Owners")
  assert.match(agreed({ goal: "فيديو", facts: [] }, ["أريد فيديو"]), /^فيديو\n\nبكلماتي:\n- أريد فيديو$/)
})

test("a reply of another shape is a failure", () => {
  for (const v of [null, "x", { ok: true }, { ok: true, talk: { next: "go", say: "x" } }, { ok: true, talk: { next: "ask" } }]) assert.equal(saneTalk(v).ok, false)
  assert.deepEqual(saneTalk({ ok: false, reason: "daily", ms: 4 }), { ok: false, reason: "daily", ms: 4 })
  const r = saneTalk({ ok: true, ms: 5, talk: { next: "ask", say: " Hi ", goal: "g", dept: null, facts: ["a", 3, " "], question: "q", options: ["x", "y"] } })
  assert.deepEqual(r, { ok: true, ms: 5, talk: { next: "ask", say: "Hi", goal: "g", dept: null, facts: ["a"], question: "q", options: ["x", "y"] } })
})

test("small talk is never the request: what comes after a greeting starts from its own words", () => {
  const hello: DoorReply = { ok: true, ms: 1, talk: { next: "chat", say: "Hi.", goal: "Greet the team", dept: null, facts: ["said hey"], question: "", options: [] } }
  const next = decide(hello, null, 0)
  assert.ok(next.kind === "say" && next.state.goal === "" && next.state.facts.length === 0)
  const chat: DoorTurn[] = [
    { role: "user", text: "hey", front: "answer" },
    { role: "assistant", text: "Hi.", front: "answer", door: next.state },
  ]
  assert.equal(heldOf(chat), null)
  assert.deepEqual(decide({ ok: false, reason: "offline", ms: 1 }, heldOf(chat), 0), { kind: "pass", skip: false })
  assert.deepEqual(wordsOf([...chat, { role: "user", text: "fix the typo", front: "answer" }]), ["fix the typo"])
})

test("a small clear request is done, not planned; a timeout says nothing about its size", () => {
  assert.deepEqual(decide(talk({ next: "run" }), null, 0), { kind: "pass", skip: true, small: true })
  assert.deepEqual(decide({ ok: false, reason: "timeout", ms: 1 }, null, 0), { kind: "pass", skip: true })
  assert.deepEqual(["tech.lane.plan", "tech.web.fix", "video.film.plan"].map(plansOnly), [true, false, false])
})

test("an agreed video goes to the film line; other departments get a plan", () => {
  assert.equal(lineWords("video", ["I want to generate a video", "Who is it for? Parents"]), "new video\nI want to generate a video\nWho is it for? Parents")
  assert.equal(lineWords("video", ["أريد فيديو"]), "فيديو جديد\nأريد فيديو")
  assert.equal(lineWords("tech", ["build a portal"]), null)
  assert.equal(lineWords(null, ["x"]), null)
})
