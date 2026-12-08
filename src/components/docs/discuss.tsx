"use client"

// docs/discuss — the line that starts a chat about a step: one field and a Send button. Presentational only: `onSend` is the caller's
// (slots.tsx builds the prompt with discuss-pure.ts and starts the chat). The words stay until it says the chat started.
import { SendIcon } from "lucide-react"
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { Text } from "./config"
import { Section } from "./step-dialog"

const copy = {
  title: { en: "Discuss this step", ar: "ناقش هذه الخطوة" },
  placeholder: { en: "What would you change, or ask about?", ar: "ماذا تريد أن تغيّر أو تسأل عنه؟" },
  send: { en: "Send", ar: "أرسل" },
} satisfies Record<string, Text>

export function Discuss({ lang, onSend, disabled }: { lang: Locale; onSend: (text: string) => Promise<boolean>; disabled?: boolean }) {
  const t = tr(lang === "ar")
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const send = async () => {
    if (disabled || sending) return
    setSending(true)
    const started = await onSend(text.trim())
    setSending(false)
    if (started) setText("")
  }
  return (
    <Section title={t(copy.title)}>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          type="text"
          dir="auto"
          value={text}
          maxLength={2000}
          disabled={disabled}
          placeholder={t(copy.placeholder)}
          aria-label={t(copy.title)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (e.preventDefault(), void send())}
          className="focus-visible:ring-2 focus-visible:ring-foreground/60"
          style={{ flex: 1, minWidth: 0, padding: "8px 12px", fontSize: 14, borderRadius: 10, border: "1px solid rgb(128 128 128 / 0.35)", background: "rgb(128 128 128 / 0.12)", color: "inherit", outline: "none" }}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => void send()}
          className="focus-visible:ring-2 focus-visible:ring-foreground/60"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 14, fontWeight: 600, borderRadius: 10, border: 0, background: "var(--foreground)", color: "var(--background)", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1, outline: "none" }}
        >
          <SendIcon style={{ width: 14, height: 14 }} className="rtl:-scale-x-100" aria-hidden />
          {t(copy.send)}
        </button>
      </div>
    </Section>
  )
}
