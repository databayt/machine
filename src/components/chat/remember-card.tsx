"use client"

// chat — the card under an answer that ends with a `kun-remember` block: the fact, a plain warning that it becomes public,
// and the person's choice. Nothing is sent until Propose; Dismiss only hides the card.
import { useState } from "react"
import { BrainIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

import { propose } from "../memory/actions"
import { copy } from "../memory/config"
import type { Remember } from "./remember-pure"

export function RememberCard({ fact, isAr, department }: { fact: Remember; isAr: boolean; department?: string | null }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "gone">("idle")
  const [error, setError] = useState<string | null>(null)
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)
  if (state === "gone") return null

  const send = async () => {
    setState("busy")
    setError(null)
    try {
      await propose({ title: fact.title, slug: fact.slug, kind: fact.type, body: fact.body, department: department ?? null })
      setState("sent")
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
      setState("idle")
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <BrainIcon className="size-4 shrink-0" aria-hidden />
        <span>{t(copy.remember)}</span>
      </p>
      <p dir="auto" className="font-medium">
        {fact.title}
      </p>
      <p dir="auto" className="whitespace-pre-wrap leading-relaxed">
        {fact.body}
      </p>
      {state === "sent" ? (
        <p role="status" className="text-muted-foreground">
          {t(copy.proposed)}
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {t(copy.public)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" className="rounded-full" disabled={state === "busy"} onClick={() => void send()}>
              {state === "busy" ? t(copy.proposing) : t(copy.propose)}
            </Button>
            <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={state === "busy"} onClick={() => setState("gone")}>
              {t(copy.dismiss)}
            </Button>
          </div>
          {error && (
            <p role="alert" dir="auto" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  )
}
