"use client"

// readiness — "Your turn": ONE step at a time inside the readiness card at the top of Setup, for the next step only this person can finish.
// A sign-in page opens inside the app, an errand goes to Abdout, an OS prompt or download opens its own pane. The
// card re-checks its one step by itself, so it ticks and the next card comes without a Done button.
import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { requestCreate, requestsMine } from "../network/actions"
import { useNativeSlot } from "../web/slot"
import { conciergeOpen, conciergeTaskClose, conciergeTaskInput, conciergeTaskOpen, conciergeTaskPlace, conciergeTaskPoll, readinessRun } from "./actions"
import {
  PROBE_EVERY_MS,
  REQUEST_EVERY_MS,
  buttonLabel,
  cardAction,
  cards,
  findRequest,
  guideLine,
  nextCard,
  openRequestFor,
  reduceRequest,
  requestIdle,
  requestLine,
  type CardAction,
} from "./concierge-pure"
import { isSeatConfigStep } from "../terminal/health"
import { pick } from "./config"
import { button, quiet } from "./parts"
import type { Readiness } from "./use-readiness"
import type { StepView } from "./types"

const words = {
  title: { en: "Your turn", ar: "دورك" },
  later: { en: "Later", ar: "لاحقاً" },
  laterCount: { en: "{n} for later", ar: "{n} لاحقاً" },
  again: { en: "Show again", ar: "أظهرها" },
  of: { en: "{i} of {n}", ar: "{i} من {n}" },
  next: { en: "Next page", ar: "الصفحة التالية" },
  close: { en: "Close the page", ar: "أغلق الصفحة" },
  yourTurn: { en: "Your turn on the page", ar: "دورك في الصفحة" },
  waiting: { en: "Waiting for the page...", ar: "بانتظار الصفحة..." },
  opening: { en: "Opening...", ar: "جارٍ الفتح..." },
  noPage: { en: "This page can't open here yet; showing the usual way.", ar: "لا تفتح هذه الصفحة هنا بعد؛ نعرض الطريقة المعتادة." },
  failed: { en: "It did not work", ar: "لم ينجح" },
  copyText: { en: "Copy text", ar: "انسخ النص" },
  copied: { en: "Copied — paste into the seat's settings, then Save", ar: "نُسخ النص — الصقه في إعدادات المقعد ثم احفظ" },
  copyFailed: { en: "Could not copy the text yet.", ar: "تعذّر نسخ النص الآن." },
}
const fill = (t: { en: string; ar: string }, isAr: boolean, vars: Record<string, number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), isAr ? t.ar : t.en)

/**
 * The card flow. Renders nothing when no step needs this person (or the catalog predates step kinds).
 * `r` is the page's readiness hook: its steps, stages and `load` keep the page and the card in step.
 */
export default function Concierge({ lang, r }: { lang: Locale; r: Readiness }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const [later, setLater] = useState<string[]>([])
  const stages = r.view?.stages ?? []
  const all = cards(r.steps, stages, r.removed)
  const card = nextCard(r.steps, stages, r.removed, later)
  if (!r.inApp || all.length === 0) return null
  const waiting = all.filter((s) => later.includes(s.id)).length
  if (!card)
    return (
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{fill(words.laterCount, isAr, { n: waiting })}</span>
        <button className={quiet} onClick={() => setLater([])}>
          {t(words.again)}
        </button>
      </div>
    )
  return (
    <section className="flex flex-col gap-3" aria-label={t(words.title)}>
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{t(words.title)}</span>
        <span dir="ltr" className="tabular-nums">
          {fill(words.of, isAr, { i: waiting + 1, n: all.length })}
        </span>
      </div>
      <StepCard key={card.id} lang={lang} step={card} r={r} onLater={() => setLater((l) => [...l, card.id])} />
    </section>
  )
}

/** One step's card. Keyed by the step: moving to the next card resets everything (timers, pages, the errand). */
function StepCard({ lang, step, r, onLater }: { lang: Locale; step: StepView; r: Readiness; onLater: () => void }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const router = useRouter()
  const action: CardAction = cardAction(step, lang)
  const [note, setNote] = useState("")
  const load = r.load
  const busy = r.busy
  // The timer is not the person: it also waits for the launch doctor, which a run of its own would stop.
  const quietNow = r.running === null

  // --- the step re-checks itself: one cheap `--check --only <id>` every 15 s while this card is on screen
  const probing = useRef(false)
  const alive = useRef(true)
  const probe = useCallback(async () => {
    if (probing.current || !alive.current) return
    probing.current = true
    try {
      await readinessRun("check", undefined, [step.id])
      if (alive.current) await load()
    } catch {
      // another run is going, or node is missing: the next tick tries again
    } finally {
      probing.current = false
    }
  }, [step.id, load])
  useEffect(() => {
    alive.current = true
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && quietNow) void probe()
    }, PROBE_EVERY_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [probe, quietNow])

  // --- a sign-in page inside the app
  const [task, setTask] = useState<{ id: string; index: number } | null>(null)
  const [pageLine, setPageLine] = useState("")
  const [pageState, setPageState] = useState<"loading" | "needs-input" | "your-turn" | "done" | "error">("loading")
  const [stage, setStage] = useState(0)
  const tasks = action.type === "task" ? action.tasks : []
  const openTask = useCallback(
    async (index: number) => {
      if (action.type !== "task") return
      setNote(t(words.opening))
      try {
        const id = await conciergeTaskOpen(step.id, action.tasks[index] ?? null)
        setPageLine("")
        setPageState("loading")
        setTask({ id, index })
        setNote("")
      } catch {
        // No adapter or address for it yet: the step's usual fix does it.
        setNote(t(words.noPage))
        void r.fix(step.id)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [action.type, step.id, r.fix],
  )
  useEffect(() => {
    if (!task) return
    let live = true
    const id = task.id
    const timer = setInterval(async () => {
      try {
        const s = await conciergeTaskPoll(id)
        if (!live) return
        setPageState(s.state)
        setPageLine(s.detail)
        if (s.state === "done") {
          setTask(null)
          setStage(task.index + 1)
          void probe()
        }
      } catch {
        // the page went away
        if (live) setTask(null)
      }
    }, 1000)
    return () => {
      live = false
      clearInterval(timer)
      void conciergeTaskClose(id)
    }
  }, [task, probe])

  // --- an errand to Abdout
  const [req, dispatch] = useReducer(reduceRequest, requestIdle)
  const want = action.type === "request" ? { type: action.request.type, workspace: action.request.workspace ?? null } : null
  useEffect(() => {
    // After a restart the errand may already be out: pick it up instead of asking twice.
    if (!want) return
    let live = true
    requestsMine()
      .then((list) => {
        const open = openRequestFor(list, want)
        if (live && open) dispatch({ t: "seen", request: open })
      })
      .catch(() => {})
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.type, want?.workspace])
  const reqId = req.id
  const reqPhase = req.phase
  useEffect(() => {
    if (reqPhase !== "waiting") return
    const timer = setInterval(() => {
      requestsMine()
        .then((list) => {
          const seen = findRequest(list, reqId)
          dispatch({ t: "seen", request: seen })
          if (seen?.status === "done") void probe()
        })
        .catch(() => {})
    }, REQUEST_EVERY_MS)
    return () => clearInterval(timer)
  }, [reqPhase, reqId, probe])
  const ask = async () => {
    if (!want) return
    dispatch({ t: "ask" })
    try {
      dispatch({ t: "seen", request: await requestCreate(want.type, want.workspace) })
    } catch (e) {
      dispatch({ t: "error", message: String(e) })
    }
  }

  // A seat's config step: the compiled instructions go to the clipboard, the person pastes and saves.
  const seatConfig = isSeatConfigStep(step.id)
  const copyInstructions = async () => {
    try {
      const { text } = await conciergeTaskInput(step.id)
      await navigator.clipboard.writeText(text)
      setNote(t(words.copied))
    } catch {
      setNote(t(words.copyFailed))
    }
  }
  const copiedOnce = useRef(false)
  useEffect(() => {
    // The page asks for the person: copy once, so the paste is ready before they reach the field.
    if (seatConfig && task && pageState === "your-turn" && !copiedOnce.current) {
      copiedOnce.current = true
      void copyInstructions()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatConfig, task, pageState])

  const go = async () => {
    setNote("")
    try {
      if (action.type === "task") await openTask(stage < tasks.length ? stage : 0)
      else if (action.type === "request") await ask()
      else if (action.type === "route") router.push(action.path)
      else if (action.type === "open") await conciergeOpen(step.id)
      else await r.fix(step.id)
    } catch (e) {
      setNote(String(e))
    }
  }

  const title = pick(step.title, isAr, step.id)
  const line = guideLine(step.guide, isAr)
  const out = action.type === "request" ? requestLine(req, isAr) : ""
  const asked = action.type === "request" && (req.phase === "asking" || req.phase === "waiting" || req.phase === "done")
  const moreKeys = action.type === "task" && !task && stage > 0 && stage < tasks.length

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="font-medium">{title}</p>
        {line && (
          <p className="mt-1 text-sm text-muted-foreground" dir="auto">
            {line}
          </p>
        )}
      </div>
      {task && <PageBox lang={lang} task={task.id} state={pageState} line={pageLine} />}
      <div className="flex flex-wrap items-center gap-2">
        {!task && !asked && (
          <button className={button} onClick={() => void go()} disabled={busy}>
            {moreKeys ? t(words.next) : buttonLabel(action, isAr)}
          </button>
        )}
        {seatConfig && task && (
          <button className={quiet} onClick={() => void copyInstructions()}>
            {t(words.copyText)}
          </button>
        )}
        {task && (
          <button className={quiet} onClick={() => setTask(null)}>
            {t(words.close)}
          </button>
        )}
        {(req.phase === "refused" || req.phase === "error") && (
          <button className={button} onClick={() => dispatch({ t: "retry" })}>
            {t(words.again)}
          </button>
        )}
        <button className={quiet} onClick={onLater}>
          {t(words.later)}
        </button>
      </div>
      {out && (
        <p className={req.phase === "refused" || req.phase === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"} dir="auto">
          {out}
        </p>
      )}
      {note && (
        <p className="text-sm text-muted-foreground" dir="auto">
          {note}
        </p>
      )}
    </div>
  )
}

/** The box a sign-in page is laid over, and the one line about it. */
function PageBox({ lang, task, state, line }: { lang: Locale; task: string; state: string; line: string }) {
  const isAr = lang === "ar"
  const place = useCallback((rect: { x: number; y: number; width: number; height: number }) => conciergeTaskPlace(task, rect), [task])
  const { slot } = useNativeSlot(place)
  const head = state === "your-turn" ? words.yourTurn : state === "error" ? words.failed : words.waiting
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">
        {isAr ? head.ar : head.en}
        {line && (
          <>
            : <span className="font-normal" dir="auto">{line}</span>
          </>
        )}
      </p>
      <div ref={slot} className="h-[420px] w-full overflow-hidden rounded-2xl border bg-background" />
    </div>
  )
}
