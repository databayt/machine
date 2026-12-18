"use client"

// permit — Claude's own question (the question card) and a finished plan (Accept / Change), inside the running turn.
import * as React from "react"

import { Button } from "@/components/ui/button"

import { Prose } from "../chat/prose"
import { Wizard } from "../chat/wizard"
import { answer, change, reply } from "./actions"
import { answersFor, questionsOf } from "./ask-pure"
import { COPY } from "./config"
import type { Ask } from "./types"

type Send = (go: () => Promise<boolean>) => Promise<void>

export function QuestionCard({ ask, isAr, send }: { ask: Ask; isAr: boolean; send: Send }) {
  const t = COPY[isAr ? "ar" : "en"]
  const questions = React.useMemo(() => questionsOf(ask.questions), [ask.questions])
  const close = () => void send(() => answer(ask.id, "deny"))
  if (questions) return <Wizard questions={questions} isAr={isAr} onSubmit={(items) => void send(() => reply(ask.id, answersFor(ask.questions, items)))} onCancel={close} />
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="bg-background flex flex-col items-start gap-3 rounded-2xl border p-4 text-sm">
      <p>{t.unreadable}</p>
      <Button type="button" size="sm" variant="outline" onClick={close}>
        {t.goOn}
      </Button>
    </div>
  )
}

export function PlanReadCard({ ask, isAr, busy, send }: { ask: Ask; isAr: boolean; busy: boolean; send: Send }) {
  const t = COPY[isAr ? "ar" : "en"]
  const [note, setNote] = React.useState<string | null>(null)
  const words = note?.trim() ?? ""
  return (
    <div role="group" aria-label={t.plan} dir={isAr ? "rtl" : "ltr"} className="bg-background flex min-w-0 flex-col gap-3 rounded-2xl border p-4 text-sm">
      <p className="font-medium">{t.plan}</p>
      <div tabIndex={0} className="max-h-[50vh] overflow-auto" dir="auto">
        <Prose text={ask.plan ?? ""} />
      </div>
      {note !== null && (
        <textarea
          autoFocus
          dir="auto"
          rows={3}
          value={note}
          aria-label={t.changeWhat}
          placeholder={t.changeWhat}
          onChange={(e) => setNote(e.target.value)}
          className="bg-foreground/5 w-full resize-none rounded-lg p-3 outline-none"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {note === null ? (
          <>
            <Button type="button" size="sm" disabled={busy} onClick={() => void send(() => answer(ask.id, "allow"))}>
              {t.accept}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setNote("")}>
              {t.change}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void send(() => answer(ask.id, "deny"))}>
              {t.notNow}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" size="sm" disabled={busy || !words} onClick={() => void send(() => change(ask.id, words))}>
              {t.sendChange}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setNote(null)}>
              {t.back}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
