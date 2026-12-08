// node --test src/components/gabriel/sprint-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { SprintTask } from "../pack/types.ts"
import { distinctiveWords, matchTask } from "./sprint-pure.ts"

const task = (over: Partial<SprintTask>): SprintTask => ({
  id: "t",
  title: "A task",
  formula: null,
  issue: null,
  owner: null,
  points: null,
  due: null,
  state: null,
  private: false,
  ...over,
})
const follow = task({ id: "a", title: "Daily follow-up list for the schools in the pipeline", issue: "databayt/hogwarts#516" })
const quotes = task({ id: "b", title: "Quotes for the schools in their free month", issue: "databayt/hogwarts#517" })
const arabic = task({ id: "c", title: "متابعة يومية للمدارس في الخط التجاري", issue: "databayt/hogwarts#520" })
const tasks = [follow, quotes, arabic]
const id = (t: SprintTask | null) => t?.issue ?? null

test("an explicit issue reference wins, in three spellings", () => {
  assert.equal(id(matchTask("work on databayt/hogwarts#517 now", tasks)), "databayt/hogwarts#517")
  assert.equal(id(matchTask("hogwarts#516", tasks)), "databayt/hogwarts#516")
  assert.equal(id(matchTask("do #520 please", tasks)), "databayt/hogwarts#520")
  // The reference beats the words: this names the follow-up list but talks about quotes.
  assert.equal(id(matchTask("quotes for the schools in their free month, see databayt/hogwarts#516", tasks)), "databayt/hogwarts#516")
})

test("a reference to nothing the sprint can match is no match, even when the words would", () => {
  assert.equal(matchTask("quotes for the schools in their free month databayt/kun#9", tasks), null)
  assert.equal(matchTask("#999", tasks), null)
  // Two references name two tasks: neither wins.
  assert.equal(matchTask("#516 and #517", tasks), null)
})

test("two distinctive words with a clear margin match", () => {
  assert.equal(id(matchTask("write the quotes for the schools in the free month", tasks)), "databayt/hogwarts#517")
  assert.equal(id(matchTask("prepare the daily follow-up for schools in the pipeline", tasks)), "databayt/hogwarts#516")
})

test("Arabic words match Arabic titles", () => {
  assert.equal(id(matchTask("جهز المتابعة اليومية للمدارس", tasks)), "databayt/hogwarts#520")
})

test("a task needs two shared words: one is not enough, and nothing else is a match", () => {
  assert.equal(matchTask("fix the login page", tasks), null)
  assert.equal(matchTask("hello", tasks), null)
  assert.equal(matchTask("", tasks), null)
  assert.equal(matchTask("send a message to the schools", tasks), null)
  assert.equal(matchTask("the schools", tasks), null)
  assert.equal(matchTask("sales hogwarts machine", tasks), null)
})

test("a tie or a thin lead is null", () => {
  // Two words for each task.
  assert.equal(matchTask("daily quotes for the schools", tasks), null)
  const twin = task({ id: "d", title: "Quotes for the schools in the free trial", issue: "databayt/hogwarts#530" })
  assert.equal(matchTask("quotes for the schools in the free month", [quotes, twin]), null)
})

test("a private or finished task never matches, by words or by reference", () => {
  const secret = task({ title: "Quotes for the schools in their free month", issue: "databayt/hogwarts#517", private: true })
  assert.equal(matchTask("quotes for the schools in their free month", [secret]), null)
  assert.equal(matchTask("databayt/hogwarts#517", [secret]), null)
  const done = task({ title: "Quotes for the schools in their free month", issue: "databayt/hogwarts#517", state: "Done" })
  assert.equal(matchTask("quotes for the schools in their free month", [done]), null)
  assert.equal(matchTask("databayt/hogwarts#517", [{ ...done, state: "closed" }]), null)
  // The private task is not borrowed by its open neighbour either.
  assert.equal(matchTask("quotes for the schools in their free month", [secret, follow]), null)
})

test("a task with no issue cannot be linked", () => {
  assert.equal(matchTask("quotes for the schools in their free month", [{ ...quotes, issue: null }]), null)
})

test("the distinctive words skip stop words, generic verbs, and department and repo names", () => {
  assert.deepEqual([...distinctiveWords("Fix the Hogwarts sales list for the schools")], ["school"])
  assert.deepEqual([...distinctiveWords("Quotes 2026 for the schools")].sort(), ["quote", "school"])
})
