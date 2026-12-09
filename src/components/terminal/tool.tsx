"use client"

// terminal — JetBrains' Terminal tool window: header (label, tabs, +, chevron, then Back or Full screen) over the xterms.
import { useCallback, useEffect, useState } from "react"
import { ArrowLeftIcon, ChevronDownIcon, Maximize2Icon, PlusIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

import { tr } from "../chat/config"
import { terminalClose, terminalLanes, terminalOpen, terminalRename, terminalSetActive, type TerminalLane } from "./actions"
import { copy } from "./config"
import { ACCENT, FONT, HEADER_BG, HEADER_BORDER, MUTED } from "./theme"
import { Icon, NameField } from "./tabs"
import { useSessions } from "./use-sessions"
import { lastGrid, TerminalView } from "./view"

/**
 * JetBrains' Terminal tool window: header (label, tabs, +, ⌄, then Back or Full screen) over a flush white
 * body. Full, it covers the whole app window and Back drops it into the page (windowed); windowed, Full
 * screen covers the window again. Sessions live in Rust, so switching never touches them: the xterms
 * remount and re-attach, replaying the scrollback.
 */
export function TerminalTool({ lang, full, onBack, onFull, onEmpty }: { lang: Locale; full: boolean; onBack: () => void; onFull: () => void; onEmpty: () => void }) {
  const t = tr(lang === "ar")
  const list = useSessions(true)
  const [lanes, setLanes] = useState<TerminalLane[] | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    terminalLanes().then(setLanes).catch(() => setLanes([]))
  }, [])
  useEffect(() => {
    if (!menu) return
    const off = () => setMenu(null)
    const key = (e: KeyboardEvent) => e.key === "Escape" && off()
    window.addEventListener("click", off)
    window.addEventListener("blur", off)
    window.addEventListener("keydown", key)
    return () => {
      window.removeEventListener("click", off)
      window.removeEventListener("blur", off)
      window.removeEventListener("keydown", key)
    }
  }, [menu])

  const sessions = list?.sessions ?? []
  const active = list?.active ?? null

  // The last session closed: nothing left to show, back to the cards.
  useEffect(() => {
    if (list && list.sessions.length === 0) onEmpty()
  }, [list, onEmpty])

  const open = useCallback(async (lane: string | null) => {
    setError(null)
    try {
      await terminalOpen(lane, lastGrid.cols, lastGrid.rows)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    }
  }, [])

  const rename = (id: string, name: string | null) => {
    setEditing(null)
    if (name !== null) void terminalRename(id, name).catch(() => {})
  }

  const flat = "flex size-7 items-center justify-center rounded-md hover:bg-black/5 data-[state=open]:bg-black/5"
  return (
    <section aria-label={t(copy.title)} dir="ltr" className="flex h-full min-h-0 min-w-0 flex-col bg-white text-[#1f2328]">
      <header
        className="flex h-12 shrink-0 items-stretch border-b ps-5 pe-3 text-[15px]"
        style={{ background: HEADER_BG, borderColor: HEADER_BORDER }}
      >
        <span className="flex items-center pe-5 font-semibold">{t(copy.title)}</span>
        <div role="tablist" className="flex min-w-0 items-stretch gap-1 overflow-x-auto">
          {sessions.map((s) => {
            const on = s.id === active
            return (
              <div
                key={s.id}
                role="presentation"
                className="group relative flex shrink-0 items-center gap-1.5 px-3"
                onContextMenu={(e) => {
                  e.preventDefault()
                  setMenu({ id: s.id, x: e.clientX, y: e.clientY })
                }}
              >
                {editing === s.id ? (
                  <NameField session={s} onDone={(n) => rename(s.id, n)} />
                ) : (
                  <button
                    role="tab"
                    aria-selected={on}
                    onClick={() => void terminalSetActive(s.id).catch(() => {})}
                    onDoubleClick={() => setEditing(s.id)}
                    className={cn("max-w-48 truncate", !s.alive && "opacity-50")}
                  >
                    {s.name}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`${t(copy.close)} ${s.name}`}
                  onClick={() => void terminalClose(s.id).catch(() => {})}
                  className="flex size-4 items-center justify-center rounded-sm hover:bg-black/10"
                  style={{ color: "#a8abb5" }}
                >
                  <XIcon className="size-3" />
                </button>
                {on && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 rounded-t-full" style={{ background: ACCENT }} />}
              </div>
            )
          })}
        </div>
        <div className="flex items-center gap-0.5 ps-1" style={{ color: MUTED }}>
          <Icon label={t(copy.add)} onClick={() => void open(null)}>
            <PlusIcon className="size-4" />
          </Icon>
          <DropdownMenu dir={lang === "ar" ? "rtl" : "ltr"}>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={t(copy.choose)} title={t(copy.choose)} className={flat}>
                <ChevronDownIcon className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-[120]">
              <DropdownMenuItem onSelect={() => void open(null)}>{t(copy.local)}</DropdownMenuItem>
              {lanes === null || lanes.length === 0 ? null : <DropdownMenuSeparator />}
              {lanes?.map((l) => (
                <DropdownMenuItem key={l.id} disabled={!l.installed} onSelect={() => void open(l.id)}>
                  <span className="w-3 font-mono font-semibold">{l.id}</span>
                  <span className="flex-1">{l.name}</span>
                  {!l.installed && <span className="text-xs text-muted-foreground">{t(copy.notInstalled)}</span>}
                </DropdownMenuItem>
              ))}
              {lanes?.length === 0 && <DropdownMenuItem disabled>{t(copy.noLanes)}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="ms-auto flex items-center ps-3">
          <button
            type="button"
            onClick={full ? onBack : onFull}
            title={full ? `${t(copy.back)} (Esc)` : t(copy.fullScreen)}
            className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[14px] hover:bg-black/5"
            style={{ color: MUTED }}
          >
            {full ? <ArrowLeftIcon className={cn("size-4", lang === "ar" && "rotate-180")} /> : <Maximize2Icon className="size-4" />}
            {full ? t(copy.back) : t(copy.fullScreen)}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col bg-white">
        {error && (
          <p className="px-3 pt-2 text-[13px] text-red-700" style={{ fontFamily: FONT }}>
            {error}
          </p>
        )}
        {/* Mounted for the life of the session: this view's xterm outlives a tab switch. */}
        {sessions.map((s) => (
          <TerminalView key={s.id} session={s} active={s.id === active} ended={t(copy.ended)} />
        ))}
      </div>

      {menu && (
        <div
          role="menu"
          className="fixed z-[110] min-w-32 rounded-md border bg-white p-1 text-[13px] shadow-md"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            role="menuitem"
            className="w-full rounded-sm px-2 py-1.5 text-start hover:bg-black/5"
            onClick={() => {
              setEditing(menu.id)
              setMenu(null)
            }}
          >
            {t(copy.rename)}
          </button>
        </div>
      )}
    </section>
  )
}
