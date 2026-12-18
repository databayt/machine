"use client"

// model — the two choices every run follows: which Claude model, and what happens when Claude is unavailable. Drawn on Settings → Model
// and, one at a time, beside the step it belongs to in the Docs guide.
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"

import type { Copy } from "../chat/config"
import { loadSettings, saveSettings } from "../settings/actions"
import { runState } from "../chat/actions"
import { MODE_NAME, MODE_NOTE, type Mode } from "../chat/permission-pure"
import type { PermissionMode } from "../driver/permission"
import type { FallbackPolicy, ModelPolicy } from "../settings/types"
import { copy } from "./config"

type PolicyKey = "model_policy" | "fallback" | "permission"
type Saved = { model_policy: ModelPolicy; fallback: FallbackPolicy; permission: PermissionMode }

const MODEL_CHOICES: { value: ModelPolicy; name: Copy; note: Copy }[] = [
  { value: "auto", name: copy.policyAuto, note: copy.policyAutoNote },
  { value: "opus", name: copy.policyOpus, note: copy.policyOpusNote },
  { value: "sonnet", name: copy.policySonnet, note: copy.policySonnetNote },
]
const FALLBACK_CHOICES: { value: FallbackPolicy; name: Copy; note: Copy }[] = [
  { value: "auto", name: copy.fallbackAuto, note: copy.fallbackAutoNote },
  { value: "ask", name: copy.fallbackAsk, note: copy.fallbackAskNote },
  { value: "off", name: copy.fallbackOff, note: copy.fallbackOffNote },
]
// Plan is a mode for one chat (shift+tab), not one to start every chat in.
const PERMISSION_CHOICES = (["bypass", "auto", "acceptedits", "manual"] as const satisfies readonly Mode[]).map((value) => ({ value, name: MODE_NAME[value], note: MODE_NOTE[value] }))

/** Model policy, Fallback and Permission: three small radio groups, saved to Settings the moment one is picked. `only` draws one of them (the Docs guide). */
export function Policies({ t, only }: { t: (c: Copy) => string; only?: PolicyKey }) {
  const [saved, setSaved] = useState<Saved>({ model_policy: "auto", fallback: "auto", permission: "bypass" })
  const [bypass, setBypass] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadSettings()
      .then((s) => s && setSaved({ model_policy: s.model_policy, fallback: s.fallback, permission: s.permission }))
      .catch((e) => setError(String(e)))
    void runState().then((r) => setBypass(r?.bypass_allowed ?? true))
  }, [])

  async function pick<K extends PolicyKey>(key: K, value: (typeof saved)[K]) {
    setError(null)
    const before = saved
    setSaved({ ...saved, [key]: value })
    try {
      // Read the stored settings fresh so nothing else on the page is overwritten.
      const fresh = await loadSettings()
      if (!fresh) return
      const out = await saveSettings({ ...fresh, [key]: value })
      setSaved({ model_policy: out.model_policy, fallback: out.fallback, permission: out.permission })
    } catch (e) {
      setSaved(before)
      setError(String(e))
    }
  }

  return (
    <div className={cn("grid grid-cols-1 gap-3", !only && "md:grid-cols-2")}>
      {(!only || only === "model_policy") && <Group title={t(copy.policyTitle)} intro={t(copy.policyIntro)} name="model_policy" value={saved.model_policy} choices={MODEL_CHOICES} t={t} onPick={(v) => void pick("model_policy", v)} />}
      {(!only || only === "fallback") && <Group title={t(copy.fallbackTitle)} intro={t(copy.fallbackIntro)} name="fallback" value={saved.fallback} choices={FALLBACK_CHOICES} t={t} onPick={(v) => void pick("fallback", v)} />}
      {(!only || only === "permission") && (
        <Group
          title={t(copy.permissionTitle)}
          intro={t(bypass ? copy.permissionIntro : copy.permissionReadOnly)}
          name="permission"
          value={!bypass && saved.permission === "bypass" ? "auto" : saved.permission}
          choices={PERMISSION_CHOICES.filter((c) => bypass || c.value !== "bypass") as { value: PermissionMode; name: Copy; note: Copy }[]}
          t={t}
          onPick={(v) => void pick("permission", v)}
        />
      )}
      {error && <p className={cn("text-destructive text-sm", !only && "md:col-span-2")}>{error}</p>}
    </div>
  )
}

function Group<V extends string>({
  title,
  intro,
  name,
  value,
  choices,
  t,
  onPick,
}: {
  title: string
  intro: string
  name: string
  value: V
  choices: { value: V; name: Copy; note: Copy }[]
  t: (c: Copy) => string
  onPick: (v: V) => void
}) {
  return (
    <fieldset className="bg-background flex min-w-0 flex-col gap-2 rounded-2xl p-4">
      <legend className="sr-only">{title}</legend>
      <span className="font-semibold">{title}</span>
      <span className="text-muted-foreground text-sm">{intro}</span>
      {choices.map((c) => (
        <label key={c.value} className={cn("flex cursor-pointer items-start gap-3 rounded-xl p-2 transition-colors", value === c.value ? "bg-muted" : "hover:bg-muted/50")}>
          <input type="radio" name={name} checked={value === c.value} onChange={() => onPick(c.value)} className="mt-1 size-4 shrink-0 accent-foreground" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-medium">{t(c.name)}</span>
            <span className="text-muted-foreground text-xs">{t(c.note)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
