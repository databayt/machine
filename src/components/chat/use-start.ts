"use client"

// chat — the wiring of `startRequest` (the controller is ./start, the decisions ./start-pure): the card, the silent department switch,
// the run, the gear's round button and ring, the handoff a button left, and the settings it reads fresh. Everything the chat owns is
// read through `inputs.current` at call time, so a start that spans renders always sees the newest ones.
import { type Dispatch, type MutableRefObject, type SetStateAction, useEffect, useMemo, useRef, useState } from "react"

import type { Gear } from "../gear/content"
import type { GateSource } from "../gate/types"
import type { IntentPick } from "../intent/types"
import { note } from "../intent/doing-pure"
import { intentQuestions } from "../intent/actions"
import type { StationFocus } from "../pack/types"
import { fill as fillFormula, stationLog } from "../pack/actions"
import { filedQuery, orderMessage } from "./accept"
import { emitChatResult } from "./result"
import { copy, tr } from "./config"
import { handoffPlans, hasHandoff, onHandoff, takeHandoff } from "./handoff"
import type { Message } from "./message"
import { type Family, familyOf } from "./model-pure"
import { Starter } from "./start"
import { KUN } from "./target-pure"
import { IDLE, gateFor, handoffPlan, promptWithRefs, type RunJob, type StartDeps, type StartReq, type StartView } from "./start-pure"

/** What a run is sent with (the part of `send`'s options a started request uses). */
export interface RunOpts {
  title?: string
  formula?: string
  model?: Family | null
  effort?: string | null
  session?: string | null
  gate?: { source: GateSource; mode: "record"; picks?: IntentPick[] }
  dirs?: string[]
  words?: string
  target?: string
}

export interface StartInputs {
  isAr: boolean
  dept: string
  repo: string
  /** The repos list of the department: a new identity means the department's own list arrived. */
  repos: readonly unknown[]
  /** The department whose pack the chat holds routes for. */
  packDept: string | null
  chooseDept: (name: string) => Promise<boolean>
  busy: () => boolean
  messages: () => Message[]
  setMessages: Dispatch<SetStateAction<Message[]>>
  scrollToBottom: () => void
  draft: MutableRefObject<string>
  setBoxHas: (has: boolean) => void
  slotsFor: (id: string, set: Record<string, string>) => Record<string, string>
  focus: () => StationFocus
  /** The tap's clock, the filled formula remembered, the formula a run belongs to. */
  tapped: () => void
  remember: (id: string, slots: Record<string, string>, prompt: string) => void
  setStation: (v: { id: string; record: string } | null) => void
  stage: MutableRefObject<unknown>
  task: boolean
  setSession: (s: null) => void
  setFiling: (v: { query: string; since: string; n: number }) => void
  send: (prompt: string, base: Message[], route: string | null, extra: { card: { sentence: string } }, opts: RunOpts) => Promise<void>
  sendRouted: (text: string, source: "typed", picks: [], dirs: [], route: string | null) => Promise<void> | void
  routeIds: () => string[]
  /** The department's first plan-mode route, or null. */
  planRoute: () => string | null
  /** The repo of this whole chat, over the one picked (a reply must run in the folder the chat began in). */
  setChatRepo: (repo: string | null) => void
  setSettingsOpen: (open: boolean) => void
  gear: Pick<Gear, "composedRef" | "enough">
  newChat: () => void
  fillBox: (text: string) => void
}

/** Waits (at most 3 s) for the chat to be in the department it switched to silently: its state, its pack's routes and its repos. False: it never was. */
async function settled(inputs: MutableRefObject<StartInputs>, dept: string, reposBefore: readonly unknown[]): Promise<boolean> {
  for (let i = 0; i < 60; i++) {
    const p = inputs.current
    if (p.dept === dept && p.packDept === dept && p.repos !== reposBefore) return true
    await new Promise((r) => setTimeout(r, 50))
  }
  return false
}

export function useStart(inApp: boolean, inputs: MutableRefObject<StartInputs>, readAskFirst: () => Promise<boolean>, deptNow: string, emptyNow: boolean, planReady: string | null) {
  const [view, setView] = useState<StartView>(IDLE)
  const deps = useRef<StartDeps | null>(null)
  const starter = useMemo(() => new Starter(() => deps.current!), [])
  useEffect(() => starter.subscribe(setView), [starter])
  /** Where the one-line card of a request being started sits in the transcript. */
  const cardAt = useRef<number | null>(null)
  /** The department a start is switching to itself: the clear on a department change must not stop it. */
  const intended = useRef<string | null>(null)

  const dropCard = () => {
    const i = cardAt.current
    cardAt.current = null
    if (i === null) return
    inputs.current.setMessages((all) => (all[i]?.card && all[i]?.command ? all.filter((_, n) => n !== i) : all))
  }
  /** The silent switch to the request's department, finished; its name. Throws when it is refused or its routes or repos never came. */
  const moveTo = async (dept: string): Promise<string> => {
    if (!dept || dept === inputs.current.dept) return inputs.current.dept
    const before = inputs.current.repos
    intended.current = dept
    const ok = await inputs.current.chooseDept(dept).catch(() => false)
    if (ok && (await settled(inputs, dept, before))) return dept
    intended.current = null
    throw new Error("department refused or not ready")
  }
  deps.current = {
    busy: () => inputs.current.busy(),
    askFirst: readAskFirst,
    questions: (r) => intentQuestions(r),
    repo: () => inputs.current.repo || null,
    lang: () => (inputs.current.isAr ? "ar" : "en"),
    showCard: (sentence) => {
      const p = inputs.current
      note("action", `the request "${sentence}"`)
      p.draft.current = ""
      p.setBoxHas(false)
      cardAt.current = p.messages().length
      p.setMessages((all) => [...all, { role: "user", text: sentence, tools: [], live: null, local: true, front: "answer", command: true, card: { sentence } }])
      requestAnimationFrame(() => inputs.current.scrollToBottom())
    },
    dropCard,
    closePanel: () => inputs.current.setSettingsOpen(false),
    openPanel: () => inputs.current.setSettingsOpen(true),
    fill: async (req, set) => {
      const dept = await moveTo(req.dept)
      // The newest render's: after a switch the repo, the slots and the focus are the new department's.
      const p = inputs.current
      p.tapped()
      const slots = p.slotsFor(req.formula!, set)
      const f = await fillFormula(dept, req.formula!, p.repo || null, slots, p.focus())
      p.remember(f.id, slots, f.prompt)
      return { filled: f, slots }
    },
    run: async (job: RunJob) => {
      const p = inputs.current
      const { req, filled: f, sentence } = job
      p.setStation({ id: f.id, record: f.record })
      void stationLog(req.dept || p.dept, p.repo || null, f.id, "pick")
      p.setSettingsOpen(false)
      const at = cardAt.current
      cardAt.current = null
      const all = p.messages()
      const fresh = p.stage.current !== null
      p.stage.current = null
      if (fresh) {
        p.setSession(null)
        p.setChatRepo(null)
      }
      const base = fresh ? [] : at !== null && all[at]?.card ? all.slice(0, at) : all
      const order = f.record === "issue"
      const gate = gateFor(req, { task: p.task, stage: fresh, order })
      const text = promptWithRefs(f.prompt, req)
      const done = p.send(order ? orderMessage(text, f.id) : text, base, f.route ?? req.route ?? null, { card: { sentence } }, {
        title: sentence,
        formula: f.id,
        model: familyOf(f.model),
        effort: f.effort,
        ...(gate ? { gate } : {}),
        ...(req.dirs?.length ? { dirs: req.dirs } : {}),
        words: req.words ?? "",
        ...(fresh ? { session: null } : {}),
      })
      if (order) {
        const query = filedQuery("issue", null, text)
        if (query) p.setFiling({ query, since: new Date().toISOString().slice(0, 10), n: Date.now() })
        p.setStation(null)
      }
      await done
    },
    sendPlain: async (req: StartReq) => {
      try {
        await moveTo(req.dept)
      } catch {
        // Not the department it belongs to: nothing is sent, the words wait in the box.
        return inputs.current.fillBox(req.prompt ?? "")
      }
      const p = inputs.current
      p.setStation(null)
      if (req.plan) {
        const route = p.planRoute()
        // Never a working route: without a plan route the words wait in the box.
        if (!route) return p.fillBox(req.prompt ?? "")
        p.setChatRepo(req.plan.repo)
        const sentence = req.sentence ?? ""
        await p.send(req.prompt ?? "", p.messages(), route, { card: { sentence } }, { title: sentence, target: KUN, gate: { source: "typed", mode: "record", picks: [] } })
        return
      }
      await p.sendRouted(req.prompt ?? "", "typed", [], [], req.route && p.routeIds().includes(req.route) ? req.route : null)
    },
  }
  const startRequest = (req: StartReq) => void starter.start(req)

  /** The gear's request: the round button, or its ring when it ran out. Touched slots and the panel's questions are read before the panel closes. */
  const startGear = (auto: boolean) => {
    const p = inputs.current
    const c = p.gear.composedRef.current
    if (!c?.formula || p.busy() || starter.starting) return
    if (auto && p.draft.current.trim()) return
    const touched = [...p.gear.enough.touchedSlots]
    const known = p.gear.enough.questions
    p.gear.enough.reset()
    startRequest({
      dept: p.dept,
      formula: c.formula,
      set: c.set,
      sentence: (p.isAr ? c.sentence.ar : c.sentence.en) || c.formula,
      route: c.route,
      from: "gear",
      touched,
      auto,
      known,
    })
  }
  const auto = useRef<() => void>(() => {})
  auto.current = () => startGear(true)

  // Another department (not one a start is switching to itself): a pending request must never run in the wrong place.
  // The last department is compared: React may run an effect again with nothing changed (a development run does), and that must clear nothing.
  const lastDept = useRef(deptNow)
  useEffect(() => {
    if (lastDept.current === deptNow) return
    lastDept.current = deptNow
    if (intended.current === deptNow) {
      intended.current = null
      return
    }
    starter.clear()
    dropCard()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dropCard only reads refs
  }, [deptNow, starter])

  // A request a button handed over (`./handoff`): taken once, here, never from the address. It starts only in a quiet, empty chat.
  const take = useRef<(late?: boolean) => void>(() => {})
  take.current = (late) => {
    const p = inputs.current
    if (!p.dept) return // not ready: it waits in the slot for the next try
    // A discussion needs the department's routes, the profile and the repos here; they are a moment behind the page. After 3 s it goes to the box.
    if (handoffPlans() && planReady !== p.dept && !late) return void setTimeout(() => hasHandoff() && take.current(true), 3000)
    const plan = handoffPlan({ busy: p.busy(), empty: p.messages().length === 0, boxText: p.draft.current })
    // A finished chat gives way: the request stays in the slot for the new chat (the effect asks again when the chat is empty).
    if (plan === "reset") return p.newChat()
    const h = takeHandoff()
    if (!h) return
    if (plan === "start") startRequest({ dept: p.dept, prompt: h.prompt, sentence: h.sentence, from: "handoff", plan: h.plan })
    else if (plan === "fill") p.fillBox(h.prompt)
    else {
      // The box has words: neither the words nor the request are lost; the request is kept out and says so.
      const c = tr(p.isAr)
      emitChatResult({ session: null, source: p.dept, title: c(copy.startNot), body: c(copy.startDropped) })
    }
  }
  useEffect(() => {
    if (!inApp) return
    const tryTake = () => {
      if (hasHandoff()) take.current()
    }
    tryTake()
    return onHandoff(tryTake)
  }, [inApp, deptNow, emptyNow, planReady])

  return { starter, view, cardAt, startRequest, startGear, autoStart: auto }
}
