"use client"

import { useState } from "react"
import { BoxIcon, CheckIcon, SearchIcon } from "lucide-react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { iconButton } from "../plugins/card"

const COPY = {
  move: { en: "Move to block", ar: "انقل إلى كتلة" },
  search: { en: "Search blocks", ar: "ابحث في الكتل" },
  whole: { en: "Whole repo", ar: "المستودع كله" },
  none: { en: "No block matches.", ar: "لا كتلة مطابقة." },
}

const row = "hover:bg-muted flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-sm transition-colors"

/**
 * Move to block: the row's box opens the repo's blocks (searchable, "Whole repo" first); a pick
 * re-files the session under that block (`onMove(null)` clears it). The current one carries a check.
 */
export function MoveToBlock({
  isAr,
  name,
  current,
  blocks,
  onMove,
}: {
  isAr: boolean
  /** The session's title, for the button's label. */
  name: string
  current: string | null
  blocks: readonly string[]
  onMove: (block: string | null) => Promise<void>
}) {
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const shown = blocks.filter((b) => !q || b.toLowerCase().includes(q) || b.replace(/-/g, " ").includes(q))
  const pick = (b: string | null) => {
    setOpen(false)
    setQuery("")
    if (b !== current) void onMove(b).catch(() => {})
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery("")
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${t(COPY.move)}: ${name}`} title={t(COPY.move)} className={cn(iconButton, open && "text-foreground bg-muted")}>
          <BoxIcon className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" dir={isAr ? "rtl" : "ltr"} className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
        <label className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && shown[0]) pick(shown[0])
            }}
            placeholder={t(COPY.search)}
            aria-label={t(COPY.search)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <ul className="mt-1.5 max-h-64 overflow-y-auto">
          {!q && (
            <li>
              <button type="button" onClick={() => pick(null)} className={row}>
                <span className="flex-1 truncate text-muted-foreground">{t(COPY.whole)}</span>
                {current === null && <CheckIcon className="size-4 shrink-0" aria-hidden />}
              </button>
            </li>
          )}
          {shown.map((b) => (
            <li key={b}>
              <button type="button" onClick={() => pick(b)} className={row}>
                <BoxIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span dir="ltr" className="flex-1 truncate text-start">{b}</span>
                {current === b && <CheckIcon className="size-4 shrink-0" aria-hidden />}
              </button>
            </li>
          ))}
          {q && shown.length === 0 && <li className="px-2.5 py-1.5 text-sm text-muted-foreground">{t(COPY.none)}</li>}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
