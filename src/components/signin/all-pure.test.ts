import assert from "node:assert/strict"
import { test } from "node:test"

import type { AccountRow, RecipeRow } from "../accounts/types.ts"
import type { StepStatus } from "../setup/types.ts"
import { isSignin, lastLine, plan, signinSteps } from "./all-pure.ts"

const step = (id: string, status: StepStatus, task: string | null = null, detail = "") => ({ id, stage: "agents", status, detail, title: { en: id, ar: id }, task })
const row = (service: string, recipe: string | null, state: string): AccountRow => ({ service, recipe, title: null, category: null, state, keysPresent: 0, keysTotal: 1, renewAt: null })
const recipe = (id: string, owners: string[]): RecipeRow => ({ id, title: id, category: "social", cost: "free", owners })

test("only the steps about being signed in count", () => {
  for (const id of ["gh.auth", "win.gh.auth", "anthropic.login", "win.anthropic.login", "codex.login", "agy.eligible", "seat.grok.signin"]) assert.ok(isSignin(id), id)
  for (const id of ["anthropic.plan", "codex.cli", "seat.grok.plan", "compile.claude"]) assert.ok(!isSignin(id), id)
  assert.deepEqual(signinSteps([{ id: "gh.auth" }, { id: "codex.cli" }, { id: "codex.login" }], ["codex.login"]), ["gh.auth"])
})

test("seats first, then pages, then accounts, then what Kun cannot do", () => {
  const jobs = plan(
    [
      step("agy.eligible", "human", "agy-login", "agy: account not eligible\nmore"),
      step("codex.login", "fail", "codex-device"),
      step("anthropic.login", "pass", "claude-login"),
      step("hermes.login", "human", "hermes-login"),
      step("seat.grok.signin", "human"),
      step("seat.glm.signin", "human"),
    ],
    ["seat.glm.signin"],
    [row("cloudflare", "cloudflare", "missing"), row("neon", "neon", "ok")],
    [recipe("cloudflare", ["org"]), recipe("neon", ["org"])],
    [],
  )
  assert.deepEqual(jobs.map((j) => `${j.kind} ${j.key}`), ["seat seat.grok.signin", "page codex.login", "page hermes.login", "account account:cloudflare:org", "hand agy.eligible"])
  const last = jobs.at(-1)
  assert.equal(last?.kind === "hand" && last.why, "agy: account not eligible")
})

test("an agent that is not installed is left to Setup, never opened as a page", () => {
  assert.equal(plan([step("codex.login", "blocked", "codex-device", "after codex.cli")], [], [], [], [])[0].kind, "hand")
})

test("a brand's account is repaired for that brand, once, and a row with no recipe is left alone", () => {
  const brands = [{ id: "mkan", name: "Mkan" }, { id: "balqalam", name: "Balqalam" }]
  const jobs = plan([], [], [row("tiktok-balqalam", "tiktok", "missing"), row("tiktok-balqalam", "tiktok", "missing"), row("hosting", null, "missing")], [recipe("tiktok", ["brand"])], brands)
  assert.deepEqual(jobs.map((j) => j.kind === "account" && j.target), ["brand:balqalam"])
})

test("the agent's last line is what waits", () => {
  assert.equal(lastLine("Working\n\n**Waiting:** tick the CAPTCHA\n\n"), "Waiting: tick the CAPTCHA")
  assert.equal(lastLine(""), "")
})
