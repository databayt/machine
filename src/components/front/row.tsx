"use client"

// front — the one Settings row for the chat's front layer, beside "Send to". A switch and a line that says what it does;
// nothing else. On: a small cloud AI on Kun's server reads a new chat's first message before it goes to Claude.
import { useEffect, useState } from "react"

import { Switch } from "@/components/ui/switch"
import { loadSettings, saveSettings } from "../settings/actions"
import type { Settings } from "../settings/types"

const words = {
  title: { en: "Quick read of my first message", ar: "قراءة سريعة لرسالتي الأولى" },
  note: {
    en: "A small AI on Kun's server reads a new chat's first message so simple questions are answered fast. Off sends everything straight to Claude.",
    ar: "ذكاء اصطناعي صغير على خادم كُن يقرأ أول رسالة في المحادثة الجديدة فتُجاب الأسئلة البسيطة بسرعة. عند الإيقاف تذهب كل رسالة مباشرة إلى Claude.",
  },
}

export function FrontRow({ isAr }: { isAr: boolean }) {
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)
  const [mode, setMode] = useState<Settings["front"] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadSettings()
      .then((s) => s && setMode(s.front ?? "haiku"))
      .catch(() => setMode(null))
  }, [])

  if (mode === null) return null

  async function flip(on: boolean) {
    setBusy(true)
    try {
      // The department and the rest are saved elsewhere on this page: read what is stored now, change one field.
      const fresh = await loadSettings()
      if (fresh) setMode((await saveSettings({ ...fresh, front: on ? "haiku" : "off" })).front)
    } catch {
      // the switch keeps its value: nothing was saved
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-sm font-medium">{t(words.title)}</h2>
        <p className="text-xs text-muted-foreground">{t(words.note)}</p>
      </div>
      <Switch checked={mode !== "off"} busy={busy} onCheckedChange={(on) => void flip(on)} aria-label={t(words.title)} />
    </section>
  )
}
