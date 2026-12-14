"use client"

// setup — the box a sign-in page is laid over (a native webview in the card's slot), and the one line about it.
import { useCallback } from "react"

import type { Locale } from "@/components/local/config"

import { useNativeSlot } from "../brainstorm/slot"
import { conciergeTaskPlace } from "./actions"
import { words } from "./concierge-copy"

export function PageBox({ lang, task, state, line }: { lang: Locale; task: string; state: string; line: string }) {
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
      <div ref={slot} className="h-[var(--page-box,420px)] w-full overflow-hidden rounded-2xl border bg-background" />
    </div>
  )
}
