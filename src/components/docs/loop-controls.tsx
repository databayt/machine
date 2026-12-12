"use client"

// docs/loop-controls — the live controls a card of the Social or Outreach line carries (loop-switches-pure.ts names them): the networks of
// each brand, the model of a step, a number. They read and write kun's loop config, GET/PUT /api/machine/loops/{social|outreach}/config,
// through the app's one network edge (the machine token never reaches the page; see loop-config.ts). A PUT carries the version it read; a
// 409 re-reads and says the config changed elsewhere. When the call fails the controls are shown read-only, with a note.
import { useCallback, useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Switch } from "@/components/ui/switch"

import { useInMachine } from "../shell/content"
import { loopConfigGet, loopConfigPut } from "./loop-config"
import {
  brandsInOrder, checkNumber, choicesWith, controlsOf, currentOf, isConflict, isForbidden, modelLabel, LOOP_COPY, NAME_OF, pathOf, withControl,
  type ControlKey, type LoopDoc, type LoopId, type NumberKey,
} from "./loop-switches-pure"
import { Section } from "./step-dialog"

const note = { margin: 0, fontSize: 12, lineHeight: 1.6, color: "var(--muted-foreground)" } as const
const field = { padding: "4px 8px", borderRadius: 8, border: "1px solid var(--border)", background: "transparent", fontSize: 13, color: "var(--foreground)" } as const

/** The controls of the card `card` (its English text); nothing when it has none. */
export function LoopControls({ card, lang }: { card: string; lang: Locale }) {
  const found = controlsOf(card)
  if (!found) return null
  return <Rows loop={found.loop} keys={found.keys} lang={lang} />
}

type Status = "idle" | "saved" | "changed" | "bad"

function Rows({ loop, keys, lang }: { loop: LoopId; keys: ControlKey[]; lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const [doc, setDoc] = useState<LoopDoc | null>(null)
  const [failed, setFailed] = useState(false)
  const [forbidden, setForbidden] = useState(false)
  const [status, setStatus] = useState<Status>("idle")
  const live = useRef(true)
  // One save at a time, each on the version the one before it answered with.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    live.current = true
    setDoc(null)
    setFailed(false)
    loopConfigGet(loop)
      .then((d) => live.current && (d ? setDoc(d) : setFailed(true)))
      .catch(() => live.current && setFailed(true))
    return () => void (live.current = false)
  }, [loop])

  const change = useCallback(
    (key: ControlKey, value: boolean | string | number, at?: { brand: string; channel: string }) => {
      if (!doc) return
      const next = withControl(doc.config, key, value, at)
      if (next === doc.config) return setStatus("bad")
      setStatus("idle")
      const before = doc
      setDoc({ ...doc, config: next })
      queue.current = queue.current.then(async () => {
        try {
          const saved = await loopConfigPut(loop, before.version, next)
          if (live.current && saved) (setDoc(saved), setStatus("saved"))
        } catch (e) {
          if (!live.current) return
          if (isConflict(e)) {
            const fresh = currentOf(e) ?? (await loopConfigGet(loop).catch(() => null))
            if (fresh) setDoc(fresh)
            setStatus("changed")
          } else if (isForbidden(e)) {
            setDoc(before)
            setForbidden(true)
          } else {
            setDoc(before)
            setFailed(true)
          }
        }
      })
    },
    [doc, loop],
  )

  const off = inApp !== true || failed || forbidden || !doc
  const cfg = doc?.config
  return (
    <Section title={t(LOOP_COPY.title)}>
      {keys.map((key) => (
        <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {key === "networks" ? <Networks doc={doc} off={off} lang={lang} onChange={change} /> : <One keyName={key} value={cfg ? get(cfg, key) : undefined} off={off} lang={lang} onChange={change} />}
        </div>
      ))}
      {status === "saved" && <p style={note}>{t(LOOP_COPY.saved)}</p>}
      {status === "changed" && <p role="alert" style={{ ...note, fontWeight: 600, color: "var(--foreground)" }}>{t(LOOP_COPY.changed)}</p>}
      {status === "bad" && <p role="alert" style={{ ...note, color: "var(--destructive)" }}>{t(LOOP_COPY.badNumber)}</p>}
      {doc?.updatedBy && <p style={note}>{t(LOOP_COPY.by)} {doc.updatedBy}</p>}
      {forbidden && <p role="alert" style={note}>{t(LOOP_COPY.forbidden)}</p>}
      {(failed || inApp === false) && <p style={note}>{t(LOOP_COPY.readOnly)}</p>}
    </Section>
  )
}

const get = (cfg: NonNullable<LoopDoc["config"]>, key: ControlKey): string | number | undefined => {
  const [group, name] = pathOf(key)
  return (cfg as unknown as Record<string, Record<string, string | number>>)[group]?.[name]
}

function One({ keyName, value, off, lang, onChange }: { keyName: ControlKey; value: string | number | undefined; off: boolean; lang: Locale; onChange: (k: ControlKey, v: string | number) => void }) {
  const t = tr(lang === "ar")
  const id = `loop-${keyName.replace(":", "-")}`
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === undefined ? "" : String(value))
  const label = <label htmlFor={id} style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.5 }}>{t(NAME_OF[keyName])}</label>
  if (keyName.startsWith("model:")) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        {label}
        <select id={id} dir="ltr" disabled={off} value={shown} onChange={(e) => onChange(keyName, e.target.value)} style={field}>
          {choicesWith(shown || undefined).map((m) => (
            <option key={m} value={m}>{modelLabel(m)}</option>
          ))}
        </select>
      </div>
    )
  }
  const name = keyName.slice(4) as NumberKey
  const isTime = name === "quietStart" || name === "quietEnd" || name === "cronTime"
  const commit = () => {
    if (draft !== null && draft !== String(value)) onChange(keyName, draft)
    setDraft(null)
  }
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
      {label}
      <input
        id={id}
        dir="ltr"
        type={isTime ? "time" : "number"}
        inputMode={isTime ? undefined : "numeric"}
        disabled={off}
        value={shown}
        aria-invalid={draft !== null && checkNumber(name, draft) === null}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        style={{ ...field, width: isTime ? 110 : 90 }}
      />
    </div>
  )
}

function Networks({ doc, off, lang, onChange }: { doc: LoopDoc | null; off: boolean; lang: Locale; onChange: (k: ControlKey, v: boolean, at: { brand: string; channel: string }) => void }) {
  const t = tr(lang === "ar")
  const brands = doc ? brandsInOrder(Object.keys(doc.config.brands)) : []
  return (
    <>
      <h4 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{t(LOOP_COPY.networks)}</h4>
      {doc && brands.length === 0 && <p style={note}>{t(LOOP_COPY.noBrands)}</p>}
      {brands.map((brand) => (
        <div key={brand} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: "var(--muted-foreground)" }}>{brand}</p>
          {Object.entries(doc!.config.brands[brand].networks).map(([channel, n]) => {
            const id = `loop-net-${brand}-${channel}`
            return (
              <div key={channel} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                <label htmlFor={id} style={{ fontSize: 14, lineHeight: 1.5 }}>
                  <bdi dir="ltr">{channel}</bdi>
                  {n.shareWith ? <span style={note}> {t(LOOP_COPY.share)} <bdi dir="ltr">{n.shareWith}</bdi></span> : null}
                </label>
                <Switch id={id} checked={n.on} disabled={off} onCheckedChange={(v) => onChange("networks", v, { brand, channel })} />
              </div>
            )
          })}
        </div>
      ))}
    </>
  )
}
