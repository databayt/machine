"use client"

// terminal — one xterm bound to one session, and the grid the last visible one had.
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import { decode, onTerminalData, onTerminalExit, terminalAttach, terminalResize, terminalWrite, type SessionInfo } from "./actions"
import { freshPart } from "./pure"
import { FONT, LIGHT } from "./theme"

/** The grid the last visible terminal had: a new session starts at that size, not 80x24. */
export let lastGrid = { cols: 120, rows: 32 }

/** The keyboard goes to the terminal in front, unless something is being typed elsewhere (a tab's name). */
export function focusTerminal() {
  if (document.activeElement instanceof HTMLInputElement) return
  document.querySelector<HTMLElement>(".kun-terminal:not(.hidden) textarea")?.focus()
}

/** One xterm bound to one session. Stays mounted (hidden) while another tab is in front: attach
 *  replays the scrollback, then the live chunks follow without a gap or a repeat. */
export function TerminalView({ session, active, ended }: { session: SessionInfo; active: boolean; ended: string }) {
  const id = session.id
  const host = useRef<HTMLDivElement>(null)
  const activeRef = useRef(active)
  const refit = useRef<() => void>(() => {})
  const alive = useRef(session.alive)

  useEffect(() => {
    activeRef.current = active
    if (!active) return
    requestAnimationFrame(() => {
      refit.current()
      focusTerminal()
    })
  }, [active])

  useEffect(() => {
    let dead = false
    const cleanups: (() => void)[] = []
    ;(async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")])
      // The cell size is measured when the terminal opens; the font has to be there by then.
      await document.fonts.load('16px "JetBrains Mono Variable"').catch(() => [])
      const el = host.current
      if (dead || !el) return
      const term = new Terminal({
        cursorBlink: true,
        fontSize: 16,
        lineHeight: 1.3,
        fontFamily: FONT,
        theme: LIGHT,
        // Programs print 24-bit cream and pale colors that vanish on the white theme: xterm lifts any text below 4.5:1 (WCAG AA).
        minimumContrastRatio: 4.5,
        allowProposedApi: false,
      })
      const fit = new FitAddon()
      term.loadAddon(fit)
      term.open(el)
      cleanups.push(() => term.dispose())

      // Listen first, replay second: chunks that land meanwhile wait, and `seen` drops the overlap.
      let seen = 0
      let ready = false
      const waiting: Parameters<Parameters<typeof onTerminalData>[1]>[0][] = []
      const take = (c: (typeof waiting)[number]) => {
        const bytes = decode(c.data)
        const f = freshPart(c, bytes, seen)
        if (!f) return
        seen = f.seen
        term.write(f.bytes)
      }
      const offData = await onTerminalData(id, (c) => (ready ? take(c) : waiting.push(c)))
      const offExit = await onTerminalExit(id, (code) => {
        alive.current = false
        term.write(`\r\n\x1b[2m[${ended}${code === null ? "" : ` · ${code}`}]\x1b[0m\r\n`)
      })
      cleanups.push(offData, offExit)
      if (dead) return cleanups.forEach((c) => c())

      try {
        const a = await terminalAttach(id)
        if (dead) return cleanups.forEach((c) => c())
        term.write(decode(a.data))
        seen = a.total
      } catch (e) {
        term.write(`\x1b[31m${String(e instanceof Error ? e.message : e)}\x1b[0m\r\n`)
      }
      ready = true
      waiting.splice(0).forEach(take)
      if (!alive.current) term.write(`\r\n\x1b[2m[${ended}]\x1b[0m\r\n`)

      const input = term.onData((d) => void terminalWrite(id, d).catch(() => {}))
      // Only the tab in front sizes the pty: a hidden one measures zero.
      const push = () => {
        if (!activeRef.current || term.cols < 2) return
        lastGrid = { cols: term.cols, rows: term.rows }
        void terminalResize(id, term.cols, term.rows).catch(() => {})
      }
      const size = term.onResize(push)
      cleanups.push(() => input.dispose(), () => size.dispose())
      refit.current = () => {
        try {
          if (el.clientWidth > 0) fit.fit()
          push()
        } catch {}
      }
      const ro = new ResizeObserver(() => refit.current())
      ro.observe(el)
      cleanups.push(() => ro.disconnect())
      refit.current()
      if (activeRef.current) term.focus()
    })()
    return () => {
      dead = true
      cleanups.forEach((c) => c())
    }
    // The session is fixed for the life of this view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The terminal is always left-to-right, whatever the page's direction. 12px inside, nothing outside.
  return <div ref={host} dir="ltr" className={cn("kun-terminal min-h-0 flex-1 overflow-hidden bg-white p-3", !active && "hidden")} />
}
