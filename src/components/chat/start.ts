// chat — the controller of `startRequest`: the order is the card, the fill, the questions, the run (the decisions are in ./start-pure).
// Pure: no React, no IPC (node --test src/components/chat/start.test.ts).
import { setFrom } from "../intent/pure.ts"
import type { Answered } from "./ask-pure.ts"
import type { IntentQuestion } from "../intent/types.ts"
import { IDLE, askOf, pickQuestions, type RunJob, type StartDeps, type StartReq, type StartView } from "./start-pure.ts"

/**
 * The controller of `startRequest`: the order is the card, the fill, the questions, the run. One guard set at once keeps a double tap
 * to one run; a pending request lives here (never in a session) until it runs, is skipped, goes back or is cleared.
 */
export class Starter {
  private held: number | null = null
  private token = 0
  private epoch = 0
  view: StartView = IDLE
  private listeners = new Set<(v: StartView) => void>()

  private deps: () => StartDeps

  constructor(deps: () => StartDeps) {
    this.deps = deps
  }

  subscribe(fn: (v: StartView) => void): () => void {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  private set(v: StartView) {
    this.view = v
    for (const f of this.listeners) f(v)
  }

  private hold(): number | null {
    if (this.held !== null) return null
    this.held = ++this.token
    return this.held
  }

  private free(mine: number | null) {
    if (mine !== null && this.held === mine) this.held = null
  }

  /** True from the tap until its run is going: a typed send waits, its words stay in the box. Once the run is busy the chat's own rules apply. */
  get starting(): boolean {
    return this.held !== null && !this.deps().busy()
  }

  /** True while a start is going on (the guard), a wizard is open, or a run is busy. */
  get active(): boolean {
    return this.held !== null || this.view.phase === "asking" || this.deps().busy()
  }

  async start(req: StartReq): Promise<void> {
    const d = this.deps()
    const mine = d.busy() || this.view.phase === "asking" ? null : this.hold()
    if (mine === null) return req.refused?.()
    const epoch = this.epoch
    try {
      // A paused request is replaced by the new one: its card goes.
      if (this.view.phase === "paused") {
        this.set(IDLE)
        d.dropCard()
      }
      if (!req.formula) {
        await this.deps().sendPlain(req)
        return
      }
      const sentence = (req.sentence ?? "").trim() || req.formula
      d.showCard(sentence)
      if (req.from === "gear") d.closePanel()
      let got: Awaited<ReturnType<StartDeps["fill"]>>
      try {
        got = await d.fill(req, req.set ?? {})
      } catch {
        if (epoch !== this.epoch) return
        d.dropCard()
        if (req.from === "gear") d.openPanel()
        req.fallback?.()
        return
      }
      if (epoch !== this.epoch) return
      const filled = got.filled
      let shown: IntentQuestion[] = []
      const ask = !req.quiet && (await d.askFirst())
      if (epoch !== this.epoch) return
      if (ask) {
        const q = await d.questions({
          department: req.dept,
          formula: filled.id,
          repo: d.repo(),
          set: got.slots,
          missing: filled.missing,
          touched: req.touched ?? [],
          lang: d.lang(),
        })
        if (epoch !== this.epoch) return
        shown = pickQuestions(q ?? req.known ?? null, req.from)
      }
      if (shown.length) {
        const { asks, initial } = askOf(shown, d.lang())
        this.set({ phase: "asking", pending: { req, filled, slots: got.slots, sentence, shown, asks, initial } })
        return
      }
      await this.deps().run({ req, filled, slots: got.slots, sentence })
    } finally {
      this.free(mine)
    }
  }

  /** Run: the answers go into `set`, the formula is filled again, then it runs. Nothing goes into a session. */
  async answer(answers: readonly Answered[]): Promise<void> {
    const p = this.view.pending
    if (!p || this.view.phase !== "asking") return
    const mine = this.hold()
    if (mine === null) return
    const epoch = this.epoch
    try {
      this.set(IDLE)
      const extra = setFrom(p.shown, answers)
      let job: RunJob = { req: p.req, filled: p.filled, slots: p.slots, sentence: p.sentence }
      if (Object.keys(extra).length) {
        try {
          const again = await this.deps().fill(p.req, { ...(p.req.set ?? {}), ...extra })
          job = { ...job, filled: again.filled, slots: again.slots }
        } catch {
          // the first fill stands: nothing the person did is lost, the formula's own "not given, ask" line covers the rest
        }
      }
      if (epoch !== this.epoch) return
      await this.deps().run(job)
    } finally {
      this.free(mine)
    }
  }

  /** Skip: it runs as it is. */
  async skip(): Promise<void> {
    const p = this.view.pending
    if (!p || this.view.phase !== "asking") return
    const mine = this.hold()
    if (mine === null) return
    const epoch = this.epoch
    try {
      this.set(IDLE)
      if (epoch !== this.epoch) return
      await this.deps().run({ req: p.req, filled: p.filled, slots: p.slots, sentence: p.sentence })
    } finally {
      this.free(mine)
    }
  }

  /** Back to settings (a request from the gear): the card goes and the panel opens as it was left. */
  back(): void {
    const p = this.view.pending
    if (!p || p.req.from !== "gear") return
    this.set(IDLE)
    this.deps().dropCard()
    this.deps().openPanel()
  }

  /** Esc: the wizard closes, the card stays in the chat with Continue. */
  pause(): void {
    if (this.view.phase === "asking" && this.view.pending) this.set({ phase: "paused", pending: this.view.pending })
  }

  /** Continue: the same questions again. */
  resume(): void {
    if (this.view.phase === "paused" && this.view.pending) this.set({ phase: "asking", pending: this.view.pending })
  }

  /** A message sent by hand ends a request that waits for answers (asking or paused); a run in progress and its guard are not touched. */
  cancelPending(): void {
    if (this.view.phase !== "idle") this.set(IDLE)
  }

  /** A new chat, another department or another chat: the pending request can never run later, anywhere else. */
  clear(): void {
    this.epoch++
    this.held = null
    if (this.view.phase !== "idle") this.set(IDLE)
  }
}
