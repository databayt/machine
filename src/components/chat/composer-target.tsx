"use client"

// The home chat's target: Kun (the default), a code agent, or a chat-model seat. Small and quiet, in the
// toolbar beside the gear; the choice is kept in localStorage and `ask` reads it (see target-pure.ts).
import { ChevronDownIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

import { drivers } from "../driver/actions"
import { webSeats } from "../brainstorm/actions"
import { readyTargetRows } from "./ready-pure"
import { useReady } from "./use-ready"
import { logoOf } from "./logo-pure"
import { TargetLogo } from "./target-logo"
import { KUN, readPick, readTarget, targetName, writeTarget, type Pick, type Target } from "./target-pure"

const words = {
  label: { en: "Send to", ar: "أرسل إلى" },
  kun: { en: "Kun", ar: "كُن" },
  agents: { en: "Code agents", ar: "وكلاء البرمجة" },
  seats: { en: "Chat models", ar: "نماذج المحادثة" },
}

export function TargetPicker({ isAr }: { isAr: boolean }) {
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)
  const [target, setTarget] = useState<Target>(KUN)
  // The model (and effort) fixed for this target by /model and /effort: shown quietly beside the name.
  const [pick, setPick] = useState<Pick | null>(null)
  const [open, setOpen] = useState(false)
  const [installed, setInstalled] = useState<Set<string> | null>(null)
  const [seats, setSeats] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    const read = () => {
      const t = readTarget()
      setTarget(t)
      setPick(readPick(t))
    }
    read()
    const sync = read
    window.addEventListener("kun:chat-target", sync)
    return () => window.removeEventListener("kun:chat-target", sync)
  }, [])

  // Asked once, when the menu first opens.
  useEffect(() => {
    if (!open || installed) return
    drivers()
      .then((d) => setInstalled(new Set(d.filter((x) => x.installed).map((x) => x.kind))))
      .catch(() => setInstalled(null))
    webSeats()
      .then((l) => setSeats(l.seats.map((s) => ({ id: s.id, name: s.name }))))
      .catch(() => setSeats([]))
  }, [open, installed])

  const kunName = t(words.kun)
  const ready = useReady()
  const rows = useMemo(() => readyTargetRows(installed, seats, kunName, ready), [installed, seats, kunName, ready])
  const choose = (v: Target) => {
    writeTarget(v)
    setTarget(v)
    setPick(readPick(v))
    setOpen(false)
  }
  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors hover:bg-muted"
  const group = (g: "agent" | "seat", title: string) => {
    const list = rows.filter((r) => r.group === g)
    if (!list.length) return null
    return (
      <>
        <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{title}</p>
        {list.map((r) => (
          <button key={r.target} type="button" onClick={() => choose(r.target)} className={cn(item, r.target === target && "bg-muted")}>
            <TargetLogo src={logoOf(r.target)} />
            <bdi>{r.name}</bdi>
          </button>
        ))}
      </>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          aria-label={t(words.label)}
          title={t(words.label)}
          className={cn(
            "flex h-10 shrink-0 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground",
            target !== KUN && "text-foreground",
            open && "bg-foreground/5",
          )}
        >
          <TargetLogo src={logoOf(target, target === "agent:opencode" ? pick?.model : null)} className="size-4 p-px" />
          <bdi className="max-w-24 truncate">{targetName(target, rows, kunName)}</bdi>
          {(pick?.model || pick?.effort) && (
            <bdi className="max-w-28 truncate text-xs font-normal opacity-60" dir="ltr">
              {[pick.label || pick.model, pick.effort].filter(Boolean).join(" · ")}
            </bdi>
          )}
          <ChevronDownIcon className="size-3.5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} className="max-h-[var(--radix-popover-content-available-height)] w-52 overflow-y-auto rounded-2xl p-1.5">
        <button type="button" onClick={() => choose(KUN)} className={cn(item, target === KUN && "bg-muted")}>
          <TargetLogo src={logoOf(KUN)} />
          <bdi>{kunName}</bdi>
        </button>
        {group("agent", t(words.agents))}
        {group("seat", t(words.seats))}
      </PopoverContent>
    </Popover>
  )
}
