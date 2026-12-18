"use client"

import { useCallback, useEffect, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"

import { Button } from "@/components/ui/button"
import { voiceWordsLearned, voiceWordsRemove } from "../voice/words-actions"
import type { LearnedPair } from "../voice/types"

const WORDS = {
  title: { en: "Words I learned", ar: "كلمات تعلمتها" },
  about: {
    en: "What you changed in a dictation before sending it, when it happened twice. Speech, meetings and the chat use them. They stay on this computer.",
    ar: "ما غيّرته في إملاء قبل إرساله حين تكرّر مرتين. يستخدمها الصوت والاجتماعات والمحادثة. وتبقى على هذا الجهاز.",
  },
  remove: { en: "Remove", ar: "احذف" },
  none: { en: "Nothing yet.", ar: "لا شيء بعد." },
}

/** The pairs the speech roads use (heard → written), each with a remove button. Rust decides which pairs are in use. */
export function VoiceWordsSection({ isAr }: { isAr: boolean }) {
  const [pairs, setPairs] = useState<LearnedPair[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isTauri()) voiceWordsLearned().then(setPairs).catch((e) => setError(String(e)))
  }, [])

  const remove = useCallback(async (p: LearnedPair) => {
    setBusy(true)
    setError(null)
    try {
      setPairs(await voiceWordsRemove(p.heard, p.written))
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  if (!pairs) return null
  const word = (w: { en: string; ar: string }) => (isAr ? w.ar : w.en)
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium">{word(WORDS.title)}</h2>
      <p className="text-muted-foreground text-sm">{word(WORDS.about)}</p>
      {pairs.length === 0 && <p className="text-muted-foreground text-sm">{word(WORDS.none)}</p>}
      <ul className="space-y-1">
        {pairs.map((p) => (
          <li key={`${p.heard}→${p.written}`} className="flex items-center justify-between gap-4 text-sm">
            <span dir="auto">
              {p.heard} → {p.written}
            </span>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void remove(p)}>
              {word(WORDS.remove)}
            </Button>
          </li>
        ))}
      </ul>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </section>
  )
}
