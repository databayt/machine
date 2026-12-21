"use client"

import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { getCurrentWindow } from "@tauri-apps/api/window"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { OpenInMachine, useInMachine } from "../shell/content"
import { Logo } from "../plugins/card"
import { SHELL_TOP } from "../shell/grid"
import {
  terminalLanes,
  terminalOpen,
  terminalSetActive,
  terminalFullscreen,
  terminalWindowOpen,
  type TerminalLane,
} from "./actions"
import { copy } from "./config"
import { webSeats } from "../brainstorm/actions"
import type { SeatInfo } from "../brainstorm/types"
import { dotTitle, setupHref, type Health } from "./health"
import { readinessCards } from "../setup/actions"
import { CARDS_PAGE, TerminalCardsSkeleton, TerminalLoading } from "./loading"
import { HealthDot } from "./health-dot"
import { CARD_ORDER, host, logoOf, NO_BLURB, SEAT_LOGOS } from "./logos"
import { OpenFromLink } from "./open-from-link"
import { TerminalTool } from "./tool"
import { useSessions } from "./use-sessions"
import { lastGrid } from "./view"

import "@fontsource-variable/jetbrains-mono"
import "@xterm/xterm/css/xterm.css"
import "./scrollbar.css"

/**
 * The Terminal page: the code agents (a card per launcher; pressing one opens its terminal full
 * screen), a vertical divider, then the Brainstorm seats in the same card style (each opens the chat
 * site inside Kun at `/brainstorm/?item=<id>`).
 */
export default function TerminalContent({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const list = useSessions(inApp === true)
  const [lanes, setLanes] = useState<TerminalLane[] | null>(null)
  const [seats, setSeats] = useState<SeatInfo[] | null>(null)
  // cards: the launchers; windowed: the terminal inside the page; full: over the whole app. Its own window is `list.window`.
  const [mode, setMode] = useState<"cards" | "windowed" | "full">("cards")
  const [error, setError] = useState<string | null>(null)
  // Each card's health, by id. No entry (or a failed read) means no dot.
  const [health, setHealth] = useState<Record<string, Health>>({})
  const router = useRouter()

  useEffect(() => {
    if (!inApp) return
    const load = () =>
      readinessCards()
        .then((cs) => setHealth(Object.fromEntries(cs.map((c) => [`${c.kind}:${c.id}`, c as Health]))))
        .catch(() => {})
    load()
    window.addEventListener("focus", load)
    return () => window.removeEventListener("focus", load)
  }, [inApp])

  useEffect(() => {
    if (!inApp) return
    terminalLanes().then(setLanes).catch(() => setLanes([]))
    webSeats()
      .then((l) => setSeats(l.seats))
      .catch(() => setSeats([]))
  }, [inApp])

  /**
   * Native full screen is undone only if this page turned it on. A window the person already put in
   * full screen stays there: opening the Terminal tab, Back, or leaving the page must not pull it out.
   */
  const ours = useRef(false)
  const nativeOn = useCallback(async () => {
    const already = await getCurrentWindow().isFullscreen().catch(() => true)
    if (already) return
    ours.current = true
    await terminalFullscreen(true).catch(() => {})
  }, [])
  const nativeOff = useCallback(() => {
    if (!ours.current) return
    ours.current = false
    void terminalFullscreen(false).catch(() => {})
  }, [])
  const popOut = useCallback(() => {
    setError(null)
    terminalWindowOpen(lang).catch((e) => setError(String(e instanceof Error ? e.message : e)))
  }, [lang])
  // The terminal is in its own window: a card or a session goes there, and this page never draws it too.
  const away = list?.window === true
  const awayRef = useRef(away)
  const enter = useCallback(() => {
    if (awayRef.current) return popOut()
    setMode("full")
    void nativeOn()
  }, [nativeOn, popOut])
  const windowed = useCallback(() => {
    setMode("windowed")
    nativeOff()
  }, [nativeOff])
  const cardsPage = useCallback(() => {
    setMode("cards")
    nativeOff()
  }, [nativeOff])
  // It left for its window: the cards stay behind. It came back with sessions open: it is in the page again.
  useEffect(() => {
    if (awayRef.current === away) return
    awayRef.current = away
    if (away) cardsPage()
    else if (list && list.sessions.length > 0) windowed()
  }, [away, list, cardsPage, windowed])
  // Esc leaves full screen, unless it is typed into the terminal: the agents (Claude Code) need their Esc.
  useEffect(() => {
    if (mode !== "full") return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if ((e.target as HTMLElement | null)?.closest?.(".kun-terminal")) return
      windowed()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [mode, windowed])
  // Leaving the page leaves native full screen too; the sessions run on.
  useEffect(() => () => nativeOff(), [nativeOff])

  const start = async (lane: TerminalLane) => {
    setError(null)
    try {
      await terminalOpen(lane.id, lastGrid.cols, lastGrid.rows)
      enter()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    }
  }
  // A conversation carried over from another page: a new tab on that agent, which reads it first.
  const openWithContext = useCallback(
    async (lane: string, context: string, origin?: string, task?: string) => {
      setError(null)
      try {
        await terminalOpen(lane, lastGrid.cols, lastGrid.rows, undefined, context, origin, task)
        enter()
      } catch (e) {
        setError(String(e instanceof Error ? e.message : e))
      }
    },
    [enter],
  )
  const reopen = (id: string) => {
    void terminalSetActive(id).catch(() => {})
    enter()
  }

  if (inApp === null) return <TerminalLoading />
  if (!inApp) return <OpenInMachine lang={lang} />

  const cards = [...(lanes ?? [])].sort((x, y) => {
    const i = (l: TerminalLane) => (CARD_ORDER.includes(l.id) ? CARD_ORDER.indexOf(l.id) : CARD_ORDER.length)
    return i(x) - i(y)
  })
  const sessions = list?.sessions ?? []
  const box = "ps-[26px] pe-6 pb-6 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:ps-0 lg:pe-16 lg:pb-16"
  return (
    <>
      <Suspense fallback={null}>
        <OpenFromLink lang={lang} onOpen={(lane, context, origin, task) => void openWithContext(lane, context, origin, task)} />
      </Suspense>
      {mode === "windowed" && !away && (
        <div className={cn("flex h-full min-h-0 min-w-0 flex-col", box, SHELL_TOP)}>
          {/* Not BackButton: it climbs the address, and /terminal is a parent page. This one returns to the cards. */}
          <button type="button" onClick={cardsPage} className="mb-4 self-start text-sm text-muted-foreground transition-colors hover:text-foreground">
            {t(copy.back)}
          </button>
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl border">
            <TerminalTool lang={lang} full={false} onWindow={popOut} onFull={enter} onEmpty={cardsPage} />
          </div>
        </div>
      )}
      <div
        className={cn(mode === "windowed" && "hidden", CARDS_PAGE, SHELL_TOP)}
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-stretch lg:gap-8">
        <div className="flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col gap-2">
          {lanes === null && <TerminalCardsSkeleton />}
          {lanes?.length === 0 && <p className="text-muted-foreground">{t(copy.noLanes)}</p>}
          {cards.map((l) => (
            <button
              key={l.id}
              onClick={() => {
                const go = setupHref(health[`lane:${l.id}`], lang)
                if (go) router.push(go)
                else void start(l)
              }}
              className={cn("bg-background hover:bg-background/60 flex items-center gap-3 rounded-2xl p-4 text-start transition-colors", !l.installed && "opacity-50")}
            >
              <Logo c={{ id: l.id, name: l.name, logo: logoOf(l.id), blurb: NO_BLURB }} />
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate font-semibold">
                  <bdi>{l.name}</bdi>
                </span>
                {l.id === "f" && <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs">{t(copy.free)}</span>}
              </span>
              {l.installed ? (
                <span className="text-muted-foreground font-mono text-sm">{l.id}</span>
              ) : (
                <span className="text-muted-foreground text-sm">{t(copy.notInstalled)}</span>
              )}
              <HealthDot h={health[`lane:${l.id}`]} isAr={lang === "ar"} />
            </button>
          ))}
          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>

        {sessions.length > 0 && (
          <div className="flex max-w-md flex-col gap-1">
            <h2 className="text-muted-foreground px-1 text-sm">{t(copy.openSessions)}</h2>
            {sessions.map((s) => (
              <div key={s.id} className="hover:bg-background/60 flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors">
                <button type="button" onClick={() => reopen(s.id)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                  <Logo c={{ id: s.lane, name: s.name, logo: logoOf(s.lane), blurb: NO_BLURB }} size={28} />
                  <span className="min-w-0 flex-1 truncate">
                    <bdi>{s.name}</bdi>
                  </span>
                  {!s.alive && <span className="text-muted-foreground text-xs">{t(copy.ended)}</span>}
                </button>
                {s.origin && (
                  <Link href={`/${lang}/?s=${encodeURIComponent(s.origin)}`} className="text-muted-foreground hover:text-foreground shrink-0 text-xs transition-colors">
                    {t(copy.fromChat)}
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
        </div>

        {seats && seats.length > 0 && (
          <>
            <div aria-hidden className="bg-border h-px w-full max-w-md shrink-0 lg:h-auto lg:w-px lg:max-w-none" />
            <div className="flex w-full max-w-md flex-col gap-2">
              {seats.map((s) => {
                const h = health[`seat:${s.id}`]
                const fix = setupHref(h, lang)
                return (
                  <div key={s.id} className="bg-background hover:bg-background/60 flex items-center gap-3 rounded-2xl p-4 text-start transition-colors">
                    <Link href={`/${lang}/brainstorm/?item=${encodeURIComponent(s.id)}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <Logo c={{ id: s.id, name: s.name, logo: SEAT_LOGOS[s.id], blurb: NO_BLURB }} />
                      <span className="min-w-0 flex-1 truncate font-semibold">
                        <bdi>{s.name}</bdi>
                      </span>
                      <span dir="ltr" className="text-muted-foreground truncate text-sm">
                        {host(s.url)}
                      </span>
                    </Link>
                    {fix ? (
                      <Link href={fix} title={h ? dotTitle(h, lang === "ar") : undefined} aria-label={h ? dotTitle(h, lang === "ar") : undefined} className="flex shrink-0 items-center p-1">
                        <HealthDot h={h} isAr={lang === "ar"} />
                      </Link>
                    ) : (
                      <HealthDot h={h} isAr={lang === "ar"} />
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
        </div>
      </div>

      {mode === "full" && !away && (
        <div className="machine-pop fixed inset-0 z-[100] bg-white">
          <TerminalTool lang={lang} full onWindow={popOut} onBack={windowed} onEmpty={cardsPage} />
        </div>
      )}
    </>
  )
}
