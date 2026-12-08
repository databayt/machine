"use client"

// docs/switches — the settings a card of the Chat flow carries: aware, askFirst, autoStart. Each is saved through the settings action the
// Settings page uses (loadSettings, then saveSettings on what is stored NOW with that one setting changed), so a change here is the change
// there and nothing else is overwritten with an older copy. Outside the app they are shown and disabled, as the other controls are.
import { useCallback, useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Switch } from "@/components/ui/switch"

import { loadSettings, saveSettings } from "../settings/actions"
import { useInMachine } from "../shell/content"
import type { Text } from "./config"
import { Section } from "./step-dialog"
import { stateOf, SWITCH_COPY, SWITCH_DEFAULTS, switchesFrom, switchesOf, WHY_LOCKED, withSwitch, type SwitchKey, type SwitchSettings } from "./switches-pure"

/** Told to whoever reads the settings (the message view) after one is saved here. */
export const SWITCH_EVENT = "kun:docs-settings"

const copy = {
  title: { en: "Switches of this step", ar: "مفاتيح هذه الخطوة" },
  openApp: { en: "Open the Kun app to change these.", ar: "افتح تطبيق كُن لتغيير هذه." },
} satisfies Record<string, Text>

/** One save at a time: two quick taps read the stored settings one after the other, never both before either is saved. */
let queue: Promise<unknown> = Promise.resolve()

function useSwitchSettings(): { settings: SwitchSettings; set: (key: SwitchKey, value: boolean) => void; error: string | null; ready: boolean } {
  const [settings, setSettings] = useState<SwitchSettings>(SWITCH_DEFAULTS)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    loadSettings()
      .then((s) => live.current && (setSettings(switchesFrom(s)), setReady(!!s)))
      .catch((e) => live.current && setError(String(e)))
    return () => void (live.current = false)
  }, [])
  const set = useCallback((key: SwitchKey, value: boolean) => {
    setError(null)
    const before = settings
    setSettings((s) => ({ ...s, [key]: value }))
    queue = queue.then(async () => {
      try {
        // Read what is stored now, change the one setting, save: the rest of the file is not written back from an older read.
        const fresh = await loadSettings()
        if (!fresh) return
        const out = await saveSettings(withSwitch(fresh, key, value))
        if (live.current) setSettings(switchesFrom(out))
        window.dispatchEvent(new Event(SWITCH_EVENT))
      } catch (e) {
        if (live.current) (setSettings(before), setError(String(e)))
      }
    })
  }, [settings])
  return { settings, set, error, ready }
}

/** The switches of the card `card` (its English text); nothing when it has none. */
export function Switches({ card, lang }: { card: string; lang: Locale }) {
  const keys = switchesOf(card)
  if (keys.length === 0) return null
  return <SwitchRows keys={keys} lang={lang} />
}

function SwitchRows({ keys, lang }: { keys: SwitchKey[]; lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const { settings, set, error, ready } = useSwitchSettings()
  const off = inApp !== true || !ready
  return (
    <Section title={t(copy.title)}>
      {keys.map((key) => {
        const c = SWITCH_COPY[key]
        const s = stateOf(key, settings)
        const id = `docs-switch-${key}`
        return (
          <div key={key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <label htmlFor={id} style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.5 }}>
                {t(c.name)}
              </label>
              <Switch id={id} checked={s.on} disabled={off || s.locked} onCheckedChange={(v) => set(key, v)} aria-describedby={`${id}-note`} />
            </div>
            <p id={`${id}-note`} style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: "var(--muted-foreground)" }}>
              {t(c.note)}
            </p>
            {s.locked && (
              <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, fontWeight: 600 }}>{t(WHY_LOCKED)}</p>
            )}
          </div>
        )
      })}
      {inApp === false && <p style={{ margin: 0, fontSize: 12, color: "var(--muted-foreground)" }}>{t(copy.openApp)}</p>}
      {error && <p role="alert" style={{ margin: 0, fontSize: 12, color: "var(--destructive)" }}>{error}</p>}
    </Section>
  )
}
