"use client"

// sales — the suggestions that wait for a decision, on top of Messages: who, when, the old and the new text. The owner's Mac may use or decline
// one (declining with a reason); the author may take their own back.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Pill, useAction } from "../support/parts"
import { Num } from "./parts"
import { errorText } from "./show"
import type { Suggestion } from "./types"
import { salesSuggestDecide, salesSuggestRemove } from "./words-actions"
import { wordsCopy } from "./words-config"
import { canRemove, targetText } from "./words-pure"

const day = (iso: string): string => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" }).format(Date.parse(iso)).replace(",", "") : iso)

export function SuggestionCard({ s, lang, login, owner, onChanged }: { s: Suggestion; lang: Locale; login: string | null; owner: boolean; onChanged: () => void }) {
  const t = tr(lang === "ar")
  const act = useAction()
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState("")
  const go = async (f: () => Promise<unknown>) => {
    if ((await act.run(f)) !== undefined) onChanged()
  }
  return (
    <li className="flex min-w-0 flex-col gap-1.5 py-2 first:pt-0 last:pb-0">
      <p className="text-muted-foreground text-xs">
        <Num>{targetText(s.target)}</Num> · {t(wordsCopy.by)} <bdi>{s.by}</bdi> · <Num>{day(s.at)}</Num>
      </p>
      <Text label={t(wordsCopy.now)} text={s.before} />
      <Text label={t(wordsCopy.suggested)} text={s.body} strong />
      {s.note ? (
        <p dir="auto" className="text-muted-foreground text-xs">
          {s.note}
        </p>
      ) : null}
      <ErrorLine error={act.error ? `${t(wordsCopy.decideFailed)} ${errorText(act.error)}` : null} />
      {declining ? (
        <div className="flex items-center gap-2">
          <input dir="auto" autoFocus value={reason} maxLength={300} placeholder={t(wordsCopy.declineReason)} aria-label={t(wordsCopy.declineReason)} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.stopPropagation()} className="border-foreground/15 min-w-0 flex-1 rounded-lg border bg-transparent px-2 py-1 text-xs outline-none" />
          <Pill disabled={act.busy} onClick={() => void go(() => salesSuggestDecide(s.id, false, reason.trim() || null))}>
            {t(wordsCopy.declineSend)}
          </Pill>
          <Pill variant="ghost" onClick={() => setDeclining(false)}>
            {t(wordsCopy.cancel)}
          </Pill>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {owner ? (
            <>
              <Pill variant="default" disabled={act.busy} onClick={() => void go(() => salesSuggestDecide(s.id, true, null))}>
                {t(wordsCopy.use)}
              </Pill>
              <Pill disabled={act.busy} onClick={() => setDeclining(true)}>
                {t(wordsCopy.decline)}
              </Pill>
            </>
          ) : null}
          {canRemove(s, login, false) ? (
            <Pill variant="ghost" disabled={act.busy} onClick={() => void go(() => salesSuggestRemove(s.id))}>
              {t(wordsCopy.remove)}
            </Pill>
          ) : null}
        </div>
      )}
    </li>
  )
}

function Text({ label, text, strong }: { label: string; text: string; strong?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-muted-foreground text-[11px]">{label}</span>
      <p dir="auto" className={strong ? "bg-foreground/5 rounded-md p-2 text-xs whitespace-pre-wrap" : "text-muted-foreground line-clamp-3 text-xs whitespace-pre-wrap"}>
        {text}
      </p>
    </div>
  )
}
