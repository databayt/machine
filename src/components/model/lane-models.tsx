"use client"

// model — the model and the effort of each kind of request (Ask, Fix, Write, ...), saved on this computer. Drawn on Settings → Model, and
// one lane at a time in the chat network of the Docs. Empty means kun's own table decides. A pin above it still wins, and it says so.
import { CpuIcon, GaugeIcon } from "lucide-react"
import { useEffect, useState } from "react"

import type { Copy } from "../chat/config"
import { MenuSelect } from "../chat/department-select"
import { intentLanes } from "../gate/actions"
import type { LaneChoice } from "../gate/types"
import { loadSettings, saveSettings } from "../settings/actions"
import type { LaneModel } from "../settings/lane-models"
import type { ModelPolicy } from "../settings/types"
import { copy } from "./config"

const MODELS = ["opus", "sonnet", "haiku"] as const
const EFFORTS = ["low", "medium", "high"] as const
const MODEL_NAME: Record<string, Copy> = { opus: { en: "Opus", ar: "Opus" }, sonnet: { en: "Sonnet", ar: "Sonnet" }, haiku: { en: "Haiku", ar: "Haiku" } }
const EFFORT_NAME: Record<string, Copy> = { low: { en: "Low", ar: "منخفض" }, medium: { en: "Medium", ar: "متوسط" }, high: { en: "High", ar: "عالٍ" } }
const ICON = "size-4 shrink-0"
const EMPTY: LaneModel = { model: null, effort: null }

type Saved = { lanes: Record<string, LaneModel>; policy: ModelPolicy }

/** One row per lane; `only` draws one of them. `onSaved` hears the stored values (the map relights). */
export function LaneModels({ isAr, only, onSaved }: { isAr: boolean; only?: string; onSaved?: () => void }) {
  const t = (c: Copy): string => (isAr ? c.ar : c.en)
  const [lanes, setLanes] = useState<LaneChoice[] | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    Promise.all([intentLanes(), loadSettings()]).then(
      ([all, s]) => {
        if (!live) return
        setLanes(all)
        if (s) setSaved({ lanes: s.lane_models, policy: s.model_policy })
      },
      (e) => live && setError(String(e)),
    )
    return () => {
      live = false
    }
  }, [])

  async function store(id: string, next: LaneModel) {
    setBusy(true)
    setError(null)
    try {
      // Read the stored settings fresh so nothing else is overwritten.
      const fresh = await loadSettings()
      if (!fresh) return
      const { [id]: _, ...rest } = fresh.lane_models
      const out = await saveSettings({ ...fresh, lane_models: next.model || next.effort ? { ...rest, [id]: next } : rest })
      setSaved({ lanes: out.lane_models, policy: out.model_policy })
      onSaved?.()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const rows = lanes?.filter((l) => !only || l.id === only) ?? []
  const pin = saved && saved.policy !== "auto" ? MODEL_NAME[saved.policy]! : null
  return (
    <section className={only ? "flex flex-col gap-2 text-sm" : "bg-background flex min-w-0 flex-col gap-2 rounded-2xl p-4 text-sm"}>
      {!only && <h2 className="font-semibold">{t(copy.laneTitle)}</h2>}
      <p className="text-muted-foreground">{t(copy.laneIntro)}</p>
      {pin && <p>{t(copy.lanePinned).replace("{model}", t(pin))}</p>}
      {saved &&
        rows.map((l) => {
          const mine = saved.lanes[l.id] ?? EMPTY
          const name = isAr ? l.ar : l.en
          const model = <CpuIcon className={ICON} aria-hidden />
          const effort = <GaugeIcon className={ICON} aria-hidden />
          const byKun = (v: string | null, names: Record<string, Copy>): string => (v && names[v] ? t(copy.laneDefault).replace("{value}", t(names[v])) : t(copy.laneRoute))
          return (
            <div key={l.id} role="group" aria-label={name} className="text-muted-foreground flex flex-wrap items-center gap-x-2">
              {!only && <span className="text-foreground w-28 shrink-0 font-medium">{name}</span>}
              <MenuSelect isAr={isAr} label={`${name}: ${t(copy.laneModel)}`} icon={model} allIcon={model} allLabel={byKun(l.model, MODEL_NAME)} options={MODELS.map((m) => ({ key: m, label: t(MODEL_NAME[m]!), icon: model }))} value={mine.model} onChange={(v) => void store(l.id, { ...mine, model: v as LaneModel["model"] })} disabled={busy} layer={120} />
              <MenuSelect isAr={isAr} label={`${name}: ${t(copy.laneEffort)}`} icon={effort} allIcon={effort} allLabel={byKun(l.effort, EFFORT_NAME)} options={EFFORTS.map((e) => ({ key: e, label: t(EFFORT_NAME[e]!), icon: effort }))} value={mine.effort} onChange={(v) => void store(l.id, { ...mine, effort: v as LaneModel["effort"] })} disabled={busy} layer={120} />
              {(mine.model || mine.effort) && (
                <button type="button" disabled={busy} onClick={() => void store(l.id, EMPTY)} aria-label={`${t(copy.laneReset)}: ${name}`} className="hover:text-foreground px-2 underline-offset-4 hover:underline disabled:opacity-50">
                  {t(copy.laneReset)}
                </button>
              )}
            </div>
          )
        })}
      {lanes && rows.length === 0 && <p className="text-muted-foreground">{t(copy.laneNone)}</p>}
      {error && <p className="text-destructive">{error}</p>}
    </section>
  )
}
