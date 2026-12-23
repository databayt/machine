// node --test src/components/chat/start.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { IntentQuestion, IntentQuestions } from "../intent/types.ts"
import { parseQuestionsJson } from "./ask-pure.ts"
import { HANDOFF_TTL_MS, handOff, handoffPlans, hasHandoff, onHandoff, takeHandoff } from "./handoff.ts"
import { Starter } from "./start.ts"
import { hasCrm } from "./private-pure.ts"
import { REF_HEAD, splitReferences } from "./attach.ts"
import { IDLE, addressAction, flagsFrom, gateFor, promptWithRefs, askOf, handoffPlan, pickQuestions, usableRepo, type FilledLite, type RunJob, type StartDeps, type StartReq } from "./start-pure.ts"
import { initState, reduce, collect } from "./wizard-pure.ts"

const filled = (set: Record<string, string>, id = "sales.quote"): FilledLite => ({
  id,
  prompt: `quote for ${set.school ?? "?"} ${set.tone ?? ""}`.trim(),
  route: null,
  record: "none",
  missing: set.school ? [] : ["school"],
  model: null,
  effort: null,
})

const q = (slot: string, required: boolean, options: string[] = [], def: string | null = null): IntentQuestion => ({
  slot,
  label: { en: slot, ar: slot },
  kind: "choice" as IntentQuestion["kind"],
  required,
  options: options.map((v) => ({ value: v, label: v })),
  default: def,
})

interface Rig {
  deps: StartDeps
  log: string[]
  runs: RunJob[]
  plain: StartReq[]
  fills: Record<string, string>[]
  asked: unknown[]
  state: { busy: boolean; answer: IntentQuestions | null; failFill: boolean; askFirst: boolean; gate: Promise<void> | null }
  starter: Starter
}

function rig(answer: IntentQuestions | null = null): Rig {
  const log: string[] = []
  const runs: RunJob[] = []
  const plain: StartReq[] = []
  const fills: Record<string, string>[] = []
  const asked: unknown[] = []
  const state = { busy: false, answer, failFill: false, askFirst: true, gate: null as Promise<void> | null }
  const deps: StartDeps = {
    busy: () => state.busy,
    askFirst: async () => state.askFirst,
    fill: async (_req, set) => {
      fills.push(set)
      if (state.failFill) throw new Error("no station")
      return { filled: filled(set), slots: set }
    },
    questions: async (r) => {
      asked.push(r)
      return state.answer
    },
    repo: () => "hogwarts",
    lang: () => "en",
    showCard: (s) => void log.push(`card:${s}`),
    dropCard: () => void log.push("drop"),
    closePanel: () => void log.push("close"),
    openPanel: () => void log.push("open"),
    run: async (job) => {
      log.push("run")
      runs.push(job)
      if (state.gate) await state.gate
    },
    sendPlain: async (req) => {
      log.push("plain")
      plain.push(req)
    },
  }
  return { deps, log, runs, plain, fills, asked, state, starter: new Starter(() => deps) }
}

const REQ: StartReq = { dept: "sales", formula: "sales.quote", set: { school: "Al-Ibda" }, sentence: "Quote for Al-Ibda", from: "option" }

test("a tap runs in order: the card, the fill, then the run", async () => {
  const r = rig()
  await r.starter.start(REQ)
  assert.deepEqual(r.log, ["card:Quote for Al-Ibda", "run"])
  assert.equal(r.runs.length, 1)
  assert.deepEqual(r.fills, [{ school: "Al-Ibda" }])
})

test("a double tap starts ONE run", async () => {
  const r = rig()
  let release!: () => void
  r.state.gate = new Promise<void>((res) => (release = res))
  const a = r.starter.start(REQ)
  const b = r.starter.start(REQ) // the same tick, before anything re-rendered
  release()
  await Promise.all([a, b])
  assert.equal(r.runs.length, 1)
  assert.equal(r.fills.length, 1)
})

test("busy does nothing: no card, no fill, the panel stays open", async () => {
  const r = rig()
  r.state.busy = true
  await r.starter.start({ ...REQ, from: "gear" })
  assert.deepEqual(r.log, [])
  assert.equal(r.fills.length, 0)
})

test("a plain prompt goes through sendPlain (the gate), with no card or fill", async () => {
  const r = rig()
  await r.starter.start({ dept: "tech", prompt: "fix the login", from: "option" })
  assert.deepEqual(r.log, ["plain"])
  assert.equal(r.fills.length, 0)
})

test("no question when nothing required is open", async () => {
  const r = rig({ ready: true, questions: [q("tone", false, ["warm", "formal"], "warm")] })
  await r.starter.start(REQ)
  assert.equal(r.runs.length, 1)
  assert.equal(r.starter.view.phase, "idle")
})

test("cannot say (null) and askFirst off both run as today", async () => {
  const a = rig(null)
  await a.starter.start(REQ)
  assert.equal(a.runs.length, 1)
  const b = rig({ ready: false, questions: [q("school", true)] })
  b.state.askFirst = false
  await b.starter.start(REQ)
  assert.equal(b.runs.length, 1)
  assert.equal(b.asked.length, 0)
})

test("a required detail open: questions first, no agent; answers refill, then it runs", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["Al-Ibda", "King Fahad"])] })
  await r.starter.start({ ...REQ, set: {} })
  assert.equal(r.runs.length, 0)
  assert.equal(r.starter.view.phase, "asking")
  const p = r.starter.view.pending!
  assert.equal(p.asks.length, 1)
  assert.equal(p.asks[0]!.key, "school")
  await r.starter.answer([{ header: "school", question: "?", answer: "King Fahad", key: "school", value: "King Fahad" }])
  assert.deepEqual(r.fills, [{}, { school: "King Fahad" }]) // filled again with the answer in `set`
  assert.equal(r.runs.length, 1)
  assert.match(r.runs[0]!.filled.prompt, /King Fahad/)
  assert.equal(r.starter.view.phase, "idle")
})

test("Skip runs the first fill as it is", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A", "B"])] })
  await r.starter.start({ ...REQ, set: {} })
  await r.starter.skip()
  assert.equal(r.fills.length, 1)
  assert.equal(r.runs.length, 1)
  assert.equal(r.runs[0]!.filled.missing[0], "school")
})

test("a tap asks only the required questions, never an optional one", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"]), q("tone", false, ["x"], "x")] })
  await r.starter.start({ ...REQ, set: {} })
  assert.deepEqual(r.starter.view.pending!.shown.map((x) => x.slot), ["school"])
})

test("from the gear: required, then up to 3 untouched optional with their defaults preselected", async () => {
  const opt = [q("a", false, ["1", "2"], "2"), q("b", false, ["x", "y"], "x"), q("c", false, [], null), q("d", false, ["z"], "z")]
  const r = rig({ ready: true, questions: [q("school", true, ["A"]), ...opt] })
  await r.starter.start({ ...REQ, from: "gear", touched: ["format"] })
  const p = r.starter.view.pending!
  assert.deepEqual(p.shown.map((x) => x.slot), ["school", "a", "b", "c"])
  assert.deepEqual(p.initial, [null, 1, 0, null])
  assert.deepEqual((r.asked[0] as { touched: string[] }).touched, ["format"])
  // Run accepts the defaults: the wizard's own answers carry the preselected values.
  const w = initState(p.asks, undefined, p.initial)
  assert.deepEqual(collect(w).map((x) => [x.key, x.value]), [["a", "2"], ["b", "x"]])
})

test("from the gear with nothing to ask: it runs; the panel closed at the start", async () => {
  const r = rig({ ready: true, questions: [] })
  await r.starter.start({ ...REQ, from: "gear" })
  assert.deepEqual(r.log, ["card:Quote for Al-Ibda", "close", "run"])
})

test("Back to settings (gear only): the card goes, the panel reopens, nothing ran", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"])] })
  await r.starter.start({ ...REQ, set: {}, from: "gear" })
  r.starter.back()
  assert.equal(r.starter.view.phase, "idle")
  assert.deepEqual(r.log.slice(-2), ["drop", "open"])
  assert.equal(r.runs.length, 0)
  // A tap has no Back.
  const t = rig({ ready: false, questions: [q("school", true, ["A"])] })
  await t.starter.start({ ...REQ, set: {} })
  t.starter.back()
  assert.equal(t.starter.view.phase, "asking")
})

test("Esc keeps the card with Continue; Continue asks again; nothing is lost and nothing ran", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"])] })
  await r.starter.start({ ...REQ, set: {} })
  r.starter.pause()
  assert.equal(r.starter.view.phase, "paused")
  assert.ok(r.starter.view.pending)
  assert.equal(r.log.includes("drop"), false)
  r.starter.resume()
  assert.equal(r.starter.view.phase, "asking")
  assert.equal(r.runs.length, 0)
})

test("a new request replaces a paused one (its card goes); while asking, a tap is ignored", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"])] })
  await r.starter.start({ ...REQ, set: {} })
  await r.starter.start({ ...REQ, set: {} }) // asking: ignored
  assert.equal(r.fills.length, 1)
  r.starter.pause()
  r.state.answer = { ready: true, questions: [] }
  await r.starter.start(REQ)
  assert.ok(r.log.includes("drop"))
  assert.equal(r.runs.length, 1)
})

test("a new chat (or another department) clears the pending request: it can never run later", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"])] })
  await r.starter.start({ ...REQ, set: {} })
  r.starter.clear()
  assert.equal(r.starter.view, IDLE)
  await r.starter.answer([{ header: "school", question: "?", answer: "A", key: "school", value: "A" }])
  await r.starter.skip()
  assert.equal(r.runs.length, 0)
})

test("clear during a fill stops that start before it asks or runs", async () => {
  const r = rig({ ready: true, questions: [] })
  let release!: () => void
  const wait = new Promise<void>((res) => (release = res))
  const slow = r.deps.fill
  r.deps.fill = async (a, b) => {
    await wait
    return slow(a, b)
  }
  const s = r.starter.start(REQ)
  r.starter.clear()
  release()
  await s
  assert.equal(r.runs.length, 0)
})

test("a message sent by hand ends a pending request but never the guard of a run in progress", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"])] })
  await r.starter.start({ ...REQ, set: {} })
  r.starter.cancelPending()
  assert.equal(r.starter.view.phase, "idle")
  await r.starter.skip()
  assert.equal(r.runs.length, 0)
  // The run's own send must not free the guard: a second tap during the run starts nothing.
  const g = rig()
  let release!: () => void
  g.state.gate = new Promise<void>((res) => (release = res))
  const base = g.deps.run
  g.deps.run = async (job) => {
    g.starter.cancelPending() // what `send` does
    await base(job)
  }
  const a = g.starter.start(REQ)
  await new Promise((res) => setTimeout(res, 5))
  await g.starter.start(REQ)
  release()
  await a
  assert.equal(g.runs.length, 1)
})

test("a failed fill: a tap starts nothing and falls back; the gear reopens its panel", async () => {
  const r = rig()
  r.state.failFill = true
  let fell = 0
  await r.starter.start({ ...REQ, fallback: () => void fell++ })
  assert.equal(fell, 1)
  assert.equal(r.runs.length, 0)
  assert.deepEqual(r.log.slice(-1), ["drop"])
  const g = rig()
  g.state.failFill = true
  await g.starter.start({ ...REQ, from: "gear" })
  assert.deepEqual(g.log, ["card:Quote for Al-Ibda", "close", "drop", "open"])
})

test("pickQuestions: a typed match asks nothing when ready, and null is cannot say", () => {
  assert.deepEqual(pickQuestions(null, "typed"), [])
  assert.deepEqual(pickQuestions({ ready: true, questions: [q("a", false)] }, "typed"), [])
  assert.deepEqual(pickQuestions({ ready: false, questions: [] }, "typed"), [])
  assert.deepEqual(pickQuestions({ ready: false, questions: [q("a", true)] }, "chip").map((x) => x.slot), ["a"])
})

test("local questions may have no options (free text); an agent's own block still needs 2 to 4", () => {
  const { asks } = askOf([q("school", true, [])], "en")
  assert.equal(asks[0]!.options.length, 0)
  let w = initState(asks)
  w = reduce(w, { type: "text", text: "Nile Academy" })
  w = reduce(w, { type: "next" })
  assert.equal(w.done, "submit")
  assert.equal(collect(w)[0]!.answer, "Nile Academy")
  const block = (n: number) => ({ questions: [{ question: "Pick?", header: "Pick", options: Array.from({ length: n }, (_, i) => ({ label: `o${i}`, description: "" })) }] })
  assert.equal(parseQuestionsJson(block(0)), null)
  assert.equal(parseQuestionsJson(block(1)), null)
  assert.equal(parseQuestionsJson(block(5)), null)
  assert.equal(parseQuestionsJson(block(2))?.length, 1)
})

test("a ?prompt= address only ever fills the box: it has no way to start a request", () => {
  assert.deepEqual(addressAction("fix the login"), { kind: "fill", text: "fix the login" })
  assert.equal(addressAction("   "), null)
  assert.equal(addressAction(undefined), null)
  assert.equal(hasHandoff(), false)
})

test("a handoff is taken once; a second take, a remount or another chat finds nothing", () => {
  handOff({ prompt: "  fix #1  " }, 1000)
  assert.equal(hasHandoff(), true)
  assert.deepEqual(takeHandoff(1001), { prompt: "fix #1" })
  assert.equal(takeHandoff(1002), null)
  assert.equal(hasHandoff(), false)
})

test("a handoff wakes an open chat, and a stale one is forgotten", () => {
  let woke = 0
  const off = onHandoff(() => void woke++)
  handOff({ prompt: "go" }, 0)
  assert.equal(woke, 1)
  off()
  assert.equal(takeHandoff(HANDOFF_TTL_MS + 1), null)
  handOff({ prompt: "x" }, 0)
  assert.equal(woke, 1)
  takeHandoff(0)
})

test("handoffPlan: it starts only in a quiet, empty chat with an empty box; a run or words are never lost", () => {
  assert.equal(handoffPlan({ busy: false, empty: true, boxText: "" }), "start")
  assert.equal(handoffPlan({ busy: true, empty: true, boxText: "" }), "fill")
  assert.equal(handoffPlan({ busy: false, empty: false, boxText: " " }), "reset")
  assert.equal(handoffPlan({ busy: true, empty: false, boxText: "" }), "fill")
  assert.equal(handoffPlan({ busy: false, empty: true, boxText: "half a sentence" }), "drop")
  assert.equal(handoffPlan({ busy: true, empty: false, boxText: "x" }), "drop")
})

// ---- what a typed message carried: its References block, folders, picks and source ----------------------------------------

const BLOCK = `\n\n${REF_HEAD}\n- Nile Academy — CRM record abc123 (sales deals)\n- notes.md — /Users/x/notes.md`
const TYPED: StartReq = { ...REQ, set: {}, from: "typed", refs: BLOCK, dirs: ["/Users/x"], source: "voice", picks: [], words: "quote for the school" }

test("the filled prompt that runs ends with the same References block, and a CRM row keeps the run private", async () => {
  const r = rig({ ready: true, questions: [] })
  await r.starter.start({ ...TYPED, set: { school: "A" } })
  const job = r.runs[0]!
  const text = promptWithRefs(job.filled.prompt, job.req)
  assert.ok(text.endsWith(BLOCK))
  assert.equal(splitReferences(text)!.block, BLOCK)
  assert.equal(hasCrm(text), true)
  assert.deepEqual(job.req.dirs, ["/Users/x"])
})

test("the block, folders and source survive the answers and the refill, Skip, and Esc then Continue", async () => {
  const ask = { ready: false, questions: [q("school", true, ["A", "B"])] }
  const a = rig(ask)
  await a.starter.start(TYPED)
  await a.starter.answer([{ header: "school", question: "?", answer: "B", key: "school", value: "B" }])
  assert.equal(a.runs.length, 1)
  assert.equal(promptWithRefs(a.runs[0]!.filled.prompt, a.runs[0]!.req).endsWith(BLOCK), true)
  assert.match(a.runs[0]!.filled.prompt, /quote for B/)
  const b = rig(ask)
  await b.starter.start(TYPED)
  await b.starter.skip()
  assert.deepEqual([b.runs[0]!.req.refs, b.runs[0]!.req.dirs, b.runs[0]!.req.source], [BLOCK, ["/Users/x"], "voice"])
  const c = rig(ask)
  await c.starter.start(TYPED)
  c.starter.pause()
  c.starter.resume()
  await c.starter.skip()
  assert.equal(promptWithRefs(c.runs[0]!.filled.prompt, c.runs[0]!.req).endsWith(BLOCK), true)
  assert.deepEqual(c.runs[0]!.req.dirs, ["/Users/x"])
})

test("typed, chip and option formula runs pass the gate in record mode; the gear, a task, a stage chat and a work order pass none", () => {
  const none = { task: false, stage: false, order: false }
  assert.deepEqual(gateFor({ from: "typed", source: "voice", picks: [] }, none), { source: "voice", mode: "record", picks: [] })
  assert.deepEqual(gateFor({ from: "chip" }, none), { source: "typed", mode: "record", picks: [] })
  assert.deepEqual(gateFor({ from: "option" }, none)?.mode, "record")
  assert.equal(gateFor({ from: "gear" }, none), undefined)
  assert.equal(gateFor({ from: "typed" }, { ...none, task: true }), undefined)
  assert.equal(gateFor({ from: "typed" }, { ...none, stage: true }), undefined)
  assert.equal(gateFor({ from: "typed" }, { ...none, order: true }), undefined)
})

test("while a start is held, `starting` is true (a typed send waits, its words stay); not while the questions are open", async () => {
  const r = rig({ ready: false, questions: [q("school", true, ["A"])] })
  let release!: () => void
  const slow = r.deps.fill
  const wait = new Promise<void>((res) => (release = res))
  r.deps.fill = async (a, b) => (await wait, slow(a, b))
  const s = r.starter.start({ ...REQ, set: {} })
  assert.equal(r.starter.starting, true)
  release()
  await s
  assert.equal(r.starter.view.phase, "asking")
  assert.equal(r.starter.starting, false)
})

test("a request the door talked over is asked nothing more", async () => {
  const r = rig()
  await r.starter.start({ ...REQ, set: {}, quiet: true })
  assert.equal(r.starter.view.phase, "idle")
  assert.equal(r.runs.length, 1)
})

test("a refused department is a failed fill: nothing is filled, the fallback runs", async () => {
  const r = rig()
  r.deps.fill = async () => {
    throw new Error("department refused")
  }
  let fell = 0
  await r.starter.start({ ...REQ, dept: "tech", fallback: () => void fell++ })
  assert.equal(fell, 1)
  assert.equal(r.runs.length, 0)
})

test("the settings flags: a field missing from an older file reads as on, false reads off, nothing readable is off", () => {
  assert.deepEqual(flagsFrom({}), { askFirst: true, aware: true, door: false, oneRequest: false })
  assert.deepEqual(flagsFrom({ askFirst: false, aware: false }), { askFirst: false, aware: false, door: false, oneRequest: false })
  assert.equal(flagsFrom({ door: true }).door, true)
  assert.equal(flagsFrom({ oneRequest: true }).oneRequest, true)
  assert.deepEqual(flagsFrom(null), { askFirst: true, aware: true, door: false, oneRequest: false })
})

test("once the run is busy, `starting` is false: the chat's own rules for a busy run apply", async () => {
  const r = rig()
  let release!: () => void
  r.state.gate = new Promise<void>((res) => (release = res))
  const a = r.starter.start(REQ)
  await new Promise((res) => setTimeout(res, 0))
  assert.equal(r.runs.length, 1)
  assert.equal(r.starter.starting, true)
  r.state.busy = true
  assert.equal(r.starter.starting, false)
  release()
  await a
})

test("a start refused by another one gives the words back, and starts nothing", async () => {
  const r = rig()
  let back = 0
  const a = r.starter.start(REQ)
  await r.starter.start({ ...REQ, from: "typed", refused: () => void back++ })
  await a
  assert.equal(back, 1)
  assert.equal(r.runs.length, 1)
})

test("a new chat while the setting is read stops the start, with the questions off too", async () => {
  const r = rig()
  r.deps.askFirst = async () => {
    r.starter.clear()
    return false
  }
  await r.starter.start(REQ)
  assert.equal(r.runs.length, 0)
})

test("a discussion's handoff keeps its plan and repo; an ordinary one has none", () => {
  handOff({ prompt: "discuss", sentence: "Discuss: Repo", plan: { repo: "machine" } })
  assert.equal(handoffPlans(), true)
  assert.deepEqual(takeHandoff(), { prompt: "discuss", sentence: "Discuss: Repo", plan: { repo: "machine" } })
  handOff({ prompt: "fix it" })
  assert.equal(handoffPlans(), false)
  assert.deepEqual(takeHandoff(), { prompt: "fix it" })
})

test("a discussion names its repo only where Rust would accept it: cloned here, and in the profile or with engine access", () => {
  const here = new Set(["machine"])
  const p = (repos: string[], engine = false) => ({ repos, access: { engine } })
  assert.equal(usableRepo("machine", here, p(["machine"])), true)
  assert.equal(usableRepo("machine", here, p([], true)), true)
  assert.equal(usableRepo("machine", here, p(["hogwarts"])), false)
  assert.equal(usableRepo("machine", new Set(["hogwarts"]), p(["machine"])), false)
  assert.equal(usableRepo("machine", null, p(["machine"])), false)
  assert.equal(usableRepo("machine", here, null), false)
})
