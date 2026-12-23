// node --test src/components/chat/repos.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { cloneWhy, departmentNamed, departmentsFor, filterRepos, pickRepo, repoFor, repoLabel } from "./repos.ts"

const menu = [
  { name: "hogwarts", word: null },
  { name: "kun", word: null },
  { name: "marketing", word: "landing" },
]

test("a repo with a word shows the word; its name stays the value", () => {
  assert.equal(repoLabel(menu[2]!), "landing")
  assert.equal(repoLabel(menu[0]!), "hogwarts")
})

test("the saved repo stays while it is on the menu, else hogwarts (the first) leads", () => {
  assert.equal(pickRepo("kun", menu), "kun")
  assert.equal(pickRepo("mkan", menu), "hogwarts")
  assert.equal(pickRepo(undefined, menu), "hogwarts")
  assert.equal(pickRepo("kun", []), "")
})

test("search matches the name or the word", () => {
  assert.deepEqual(filterRepos(menu, "hogwarts", "land").map((e) => e.name), ["marketing"])
  assert.deepEqual(filterRepos(menu, "hogwarts", "MARK").map((e) => e.name), ["marketing"])
  assert.deepEqual(filterRepos(menu, "kun", "").map((e) => e.name), ["hogwarts", "marketing"])
})

test("a clone without access says who to ask; any other failure says to try again", () => {
  const failure = (message: string) => ({ code: "git", message, losses: [] })
  assert.match(cloneWhy(failure("git: fatal: could not read Username for 'https://github.com': terminal prompts disabled")).en, /do not have access/)
  assert.match(cloneWhy(failure("git: remote: Repository not found.")).en, /do not have access/)
  assert.match(cloneWhy(failure("git: fatal: repository 'https://github.com/databayt/x.git/' not found")).en, /do not have access/)
  assert.match(cloneWhy(failure("git: fatal: unable to access 'https://github.com/': Could not resolve host")).en, /Check the connection/)
  assert.match(cloneWhy("anything").ar, /تعذّر/)
})

test("a department a repo brings shows with that repo only, and always has it", () => {
  type D = { name: string; home: string | null }
  const p: { departments: D[]; repo_departments: D[] } = { departments: [{ name: "tech", home: null }], repo_departments: [{ name: "studio", home: "sajiyah" }] }
  assert.deepEqual(departmentsFor(p, "sajiyah").map((d) => d.name), ["tech", "studio"])
  assert.deepEqual(departmentsFor(p, "hogwarts").map((d) => d.name), ["tech"])
  assert.deepEqual(departmentsFor({ ...p, repo_departments: [] }, "sajiyah").map((d) => d.name), ["tech"])
  assert.deepEqual(departmentsFor(null, "sajiyah"), [])
  assert.equal(departmentNamed(p, "studio")?.home, "sajiyah")
  const entries = [...menu, { name: "sajiyah", word: null }]
  assert.equal(repoFor("sajiyah", "kun", entries), "sajiyah")
  assert.equal(repoFor(null, "kun", entries), "kun")
  assert.equal(repoFor("sajiyah", undefined, menu), "hogwarts")
})
