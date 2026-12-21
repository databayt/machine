"use client"

// Brainstorm — the seats (Claude, ChatGPT, DeepSeek, GLM, Gemini, Grok) are listed on the Terminal page; `?item=<id>` is the live
// site itself, a native webview laid over this page's content box, with one small control to send the
// conversation on. Read in the client (static export). Outside the app there are no webviews, so it
// says "open in Kun", like the Terminal.
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeftIcon, Maximize2Icon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { useVisibleInterval } from "@/lib/use-visible-interval"
import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { onTasksFresh } from "@/lib/fresh"

import { tr } from "../chat/config"
import { handOffHome } from "../chat/handoff"
import { loadTasks } from "../menu/data"
import { useDepartment } from "../menu/use-department"
import { OpenInMachine, useInMachine } from "../shell/content"
import { SHELL_TOP } from "../shell/grid"
import { PageShell } from "../shell/page"
import { terminalLanes, terminalSaveContext } from "../terminal/actions"
import { webBack, webOpen, webSeats, webStartOver, webStatus, webTranscript, type Rect, type SeatList, type SeatStatus } from "./actions"
import { copy } from "./config"
import { carryHref, handoffPrompt, MAX_CONTEXT_CHARS, seedTargets, transcriptText, type Next, type Target } from "./handoff"
import { WebLoading } from "./loading"
import { useNativeSlot } from "./slot"

export default function Brainstorm({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const item = useSearchParams().get("item")
  const [list, setList] = useState<SeatList | null>(null)

  useEffect(() => {
    if (!inApp) return
    webSeats()
      .then(setList)
      .catch(() => setList({ seats: [], missing: true }))
  }, [inApp])

  if (inApp === null) return item ? <WebLoading full /> : null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  if (item) return <Live key={item} lang={lang} id={item} name={list?.seats.find((s) => s.id === item)?.name ?? item} />
  // The seats are listed on the Terminal page now, beside the code agents.
  return <ToTerminal lang={lang} />
}

function ToTerminal({ lang }: { lang: Locale }) {
  const router = useRouter()
  useEffect(() => router.replace(`/${lang}/terminal/`), [router, lang])
  return null
}

/**
 * One seat: the page is the live site. The content box below the strip is measured and handed to Rust,
 * which lays the seat's native webview exactly over it (and hides it when this page is left or the mega
 * menu opens: a native view would otherwise sit above both).
 */
function Live({ lang, id, name }: { lang: Locale; id: string; name: string }) {
  const t = tr(lang === "ar")
  const [status, setStatus] = useState<SeatStatus | null>(null)
  const open = useCallback((rect: Rect) => webOpen(id, rect), [id])
  // A seat opens filling the window (the Terminal's `full` pattern); Back or Esc leaves for the windowed page,
  // Full screen comes back. The layer animates in, so the native view is placed only once it has settled.
  const [full, setFull] = useState(true)
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    setSettled(false)
    const done = setTimeout(() => setSettled(true), 220)
    return () => clearTimeout(done)
  }, [full])
  const { slot, failed } = useNativeSlot(open, settled)
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [full])

  // What the adapter says about the page: needs a sign-in, or the free limit is reached.
  const pollStatus = useRef<(() => unknown) | null>(null)
  useEffect(() => {
    let live = true
    const poll = () =>
      webStatus(id).then(
        (s) => live && setStatus(s),
        () => live && setStatus(null),
      )
    pollStatus.current = poll
    const first = setTimeout(poll, 2500)
    return () => {
      live = false
      pollStatus.current = null
      clearTimeout(first)
    }
  }, [id])
  useVisibleInterval(() => void pollStatus.current?.(), 5000)

  // Back walks out of a sign-in page by page; from the site's own page it leaves the site.
  const router = useRouter()
  const stepping = useRef(false)
  const back = async () => {
    if (stepping.current) return
    stepping.current = true
    const stepped = await webBack(id).catch(() => false)
    stepping.current = false
    if (stepped) void pollStatus.current?.()
    else if (full) setFull(false)
    else router.push(`/${lang}/terminal/`)
  }
  const signingIn = !!status && (status.away || (status.adapter && status.needsLogin))

  const note = failed ? t(copy.failed) : status?.limit ? `${t(copy.limit)}: ${status.limit}` : signingIn ? t(copy.signIn) : ""

  return (
    <section
      aria-label={name}
      className={cn(
        "flex min-h-0 min-w-0 flex-col",
        full
          ? "machine-pop fixed inset-0 z-[100] bg-background pt-[env(safe-area-inset-top)]"
          : `h-full ps-[26px] pe-6 pb-6 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:ps-0 lg:pe-16 lg:pb-16 ${SHELL_TOP}`,
      )}
    >
      <div className={cn("flex min-h-9 items-center gap-4 pb-3", full && "px-4 pt-2")}>
        <button type="button" onClick={() => void back()} className={cn(quiet, "flex items-center gap-1.5")} title={t(copy.back)}>
          <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
          {t(copy.back)}
        </button>
        <p role="status" className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {note}
        </p>
        {signingIn && (
          <button type="button" onClick={() => void webStartOver(id).catch(() => {})} className={quiet}>
            {t(copy.startOver)}
          </button>
        )}
        {!full && (
          <button type="button" onClick={() => setFull(true)} className={cn(quiet, "flex items-center gap-1.5")} aria-label={t(copy.fullScreen)} title={t(copy.fullScreen)}>
            <Maximize2Icon className="size-4" aria-hidden />
            {t(copy.fullScreen)}
          </button>
        )}
        <Next lang={lang} id={id} name={name} />
      </div>
      <div ref={slot} className="min-h-0 flex-1 bg-background" />
    </section>
  )
}

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

/**
 * The one control: "Send on", which opens in place (a native view covers anything that would drop over
 * the site) to the three next steps, then the installed code agents by name. A step reads the conversation
 * off the page and opens the chat with a prompt that carries it; the person presses Send there. An agent
 * gets the conversation as a file (Rust writes it; the text never goes on a command line) and starts in a
 * new Terminal tab that reads it first.
 */
function Next({ lang, id, name }: { lang: Locale; id: string; name: string }) {
  const t = tr(lang === "ar")
  const router = useRouter()
  const { dept } = useDepartment()
  const [step, setStep] = useState<"closed" | "menu" | "tasks">("closed")
  const [tasks, setTasks] = useState<{ id: string; title: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [empty, setEmpty] = useState(false)
  const [failed, setFailed] = useState(false)
  const [targets, setTargets] = useState<Target[] | null>(null)

  // The code agents that can take an opening prompt, asked for once, when the menu first opens.
  useEffect(() => {
    if (step !== "menu" || targets) return
    terminalLanes()
      .then((l) => setTargets(seedTargets(l)))
      .catch(() => setTargets([]))
  }, [step, targets])

  const send = async (next: Next, task?: string) => {
    setBusy(true)
    setEmpty(false)
    try {
      const text = transcriptText(await webTranscript(id), name)
      if (!text) return setEmpty(true)
      handOffHome(router, lang, handoffPrompt(next, name, text, task))
    } catch {
      setEmpty(true)
    } finally {
      setBusy(false)
    }
  }

  // A seat conversation is the person's own brainstorm, so every agent that can take it is offered.
  const carry = async (target: Target) => {
    setBusy(true)
    setEmpty(false)
    setFailed(false)
    try {
      const text = transcriptText(await webTranscript(id), name, MAX_CONTEXT_CHARS)
      if (!text) return setEmpty(true)
      const path = await terminalSaveContext(name, text)
      router.push(carryHref(lang, target.lane, path))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  // The task list is read once on opening; the fresh board of the department swaps in when it arrives.
  useEffect(() => {
    if (!dept) return
    return onTasksFresh(dept, (v) => setTasks((cur) => (cur ? v.board.map((k) => ({ id: k.id, title: k.title })) : cur)))
  }, [dept])

  const pickTask = () => {
    setStep("tasks")
    if (tasks) return
    if (!dept) return setTasks([])
    void loadTasks(dept).then((v) => setTasks((v?.board ?? []).map((k) => ({ id: k.id, title: k.title }))))
  }

  if (step === "closed")
    return (
      <button type="button" className={quiet} onClick={() => setStep("menu")}>
        {t(copy.send)}
      </button>
    )
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-4 gap-y-1">
      {empty && <span className="text-sm text-muted-foreground">{t(copy.nothing)}</span>}
      {failed && <span className="text-sm text-muted-foreground">{t(copy.carryFailed)}</span>}
      {step === "menu" ? (
        <>
          <button type="button" className={quiet} disabled={busy} onClick={() => void send("idea")}>
            {t(copy.idea)}
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={pickTask}>
            {t(copy.spec)}
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={() => void send("chat")}>
            {t(copy.chat)}
          </button>
          {(targets ?? []).map((a) => (
            <button key={a.lane} type="button" className={quiet} disabled={busy} onClick={() => void carry(a)}>
              <bdi>{a.name}</bdi>
            </button>
          ))}
          {targets && targets.length > 0 && <p className="basis-full text-end text-xs text-muted-foreground">{t(copy.carryNote)}</p>}
        </>
      ) : (
        <select
          autoFocus
          dir="ltr"
          disabled={busy}
          defaultValue=""
          aria-label={t(copy.pickTask)}
          onChange={(e) => e.target.value && void send("spec", e.target.value)}
          className="max-w-64 rounded-md bg-background px-2 py-1 text-sm"
        >
          <option value="">{tasks ? (tasks.length ? t(copy.pickTask) : t(copy.noTasks)) : "…"}</option>
          {(tasks ?? []).map((k) => (
            <option key={k.id} value={k.id}>
              {k.id} · {k.title}
            </option>
          ))}
        </select>
      )}
      <button type="button" className={quiet} onClick={() => setStep("closed")}>
        {t(copy.cancel)}
      </button>
    </div>
  )
}
