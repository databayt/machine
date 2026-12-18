"use client"

// docs/chat-net — the road one chat message takes, as a network: up to twelve layers from the door to the ending, and only the road itself,
// in solid green. The column at the start says where you are and what you tap (net-controls.tsx), the words beside it tell the road
// (net-panel.tsx), and a node opens the same dialog as a card of the Chat chart, with the rest of the choices in it (net-simulate.tsx).
import { useMemo, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { LaneModels } from "../model/lane-models"
import type { FlowStep, Text } from "./config"
import { MODELS } from "./models"
import { NetControls } from "./net-controls"
import { layout, onRoad, road, SIZE } from "./net-layout"
import { LightSelect, RunSelect, SentenceBox, useRuns, useSentence, type Light } from "./net-light"
import { caseOf, walkRun, walkSentence } from "./net-live"
import { NetPanel } from "./net-panel"
import { settle, walk, type Case, type Walk } from "./net-pure"
import { Simulate } from "./net-simulate"
import { chatSlots } from "./slots"
import { CHAT_CHART } from "./stations/chat-chart"
import { CHAT_DETAIL } from "./stations/chat-detail"
import { CASES } from "./stations/net-cases"
import { NET, NODES } from "./stations/net-layers"
import { StepDialog } from "./step-dialog"
import { useModels } from "./use-models"

const copy = {
  map: { en: "The chat network", ar: "شبكة المحادثة" },
  real: { en: "This control changes the app itself, not only the map.", ar: "هذا التحكم يغيّر التطبيق نفسه، لا الخريطة فقط." },
}

/** The cards of the Chat chart by their English text, so a node can borrow its card's switches and message. */
const CARDS = new Map<string, FlowStep>()
const collect = (steps: FlowStep[]): void =>
  steps.forEach((s) => {
    CARDS.set(s.text.en, s)
    s.branches?.forEach((b) => collect(b.steps))
  })
CHAT_CHART.forEach((p) => collect(p.steps))

function NetMap({ lang, walk: w, onNode }: { lang: Locale; walk: Walk; onNode: (id: string) => void }) {
  const rtl = lang === "ar"
  const t = tr(rtl)
  const net = useMemo(() => onRoad(NET, w.lit), [w])
  const at = useMemo(() => layout(net, rtl), [net, rtl])
  const lines = useMemo(() => road(net, at, rtl), [net, at, rtl])
  const lit = new Map(w.lit.map((l) => [l.id, l]))
  return (
    // Placed by hand from the left in both languages, so the box itself stays left to right; Arabic mirrors the numbers (net-layout.ts).
    <div role="group" aria-label={t(copy.map)} dir="ltr" className="relative shrink-0" style={{ width: at.width, height: at.height }}>
      <svg width={at.width} height={at.height} className="absolute inset-0" fill="none" aria-hidden>
        {lines.map((l) => (
          <path key={`${l.from} ${l.to}`} d={l.d} className="stroke-emerald-500" strokeWidth={2} />
        ))}
      </svg>
      {at.heads.map((h, i) => (
        <p key={h.id} dir={rtl ? "rtl" : "ltr"} className="absolute top-0 truncate text-center text-xs font-semibold" style={{ left: h.x, width: SIZE.w }}>
          {t(net[i]!.label)}
        </p>
      ))}
      {net.flatMap((l) => l.nodes).map((n) => {
        const b = at.boxes.get(n.id)!
        const on = lit.get(n.id)!
        const value = on.value && t(on.value)
        const label = t(n.label)
        // Both fit, or the value alone: "Technology" says more than "Department" in a lit node.
        const text = value ? (label.length + value.length <= 18 ? `${label} · ${value}` : value) : label
        const name = value ? `${label}: ${value}` : label
        return (
          <button
            key={n.id}
            type="button"
            data-net={n.id}
            dir={rtl ? "rtl" : "ltr"}
            onClick={() => onNode(n.id)}
            title={`${name}. ${t(on.why)}`}
            aria-label={name}
            className={cn(
              "absolute cursor-pointer truncate rounded-full border-2 bg-background px-2.5 text-center text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-foreground/60",
              n.id === "end:stop" ? "border-red-500 text-red-700 dark:text-red-400" : "border-emerald-500 text-foreground",
            )}
            style={{ left: b.x, top: b.y, width: SIZE.w, height: SIZE.h }}
          >
            {text}
          </button>
        )
      })}
    </div>
  )
}

export function ChatNet({ lang }: { lang: Locale }) {
  const [light, setLight] = useState<Light>("case")
  const [scenario, setScenario] = useState<string | null>(CASES[0]!.id)
  const [picked, setBase] = useState<Case>(() => settle(CASES[0]!.of))
  const { live } = useModels()
  // What Settings holds now counts on the map too, so a scenario shows the model this computer would really use.
  const base = useMemo<Case>(() => ({ ...picked, saved: { pin: live.policy === "auto" ? null : live.policy, lanes: live.lanes } }), [picked, live.policy, live.lanes])
  const [node, setNode] = useState<string | null>(null)
  // The dialog has no trigger of its own, so the button that opened it is kept: the keyboard goes back there.
  const opener = useRef<HTMLElement | null>(null)
  const typed = useSentence(lang, base, light === "words")
  const mine = useRuns(light === "mine")
  const c = light === "words" && typed.preview ? settle(caseOf(typed.preview, base)) : base
  const w: Walk = useMemo(() => {
    if (light === "mine") return mine.run ? walkRun(mine.run) : { lit: [], stopped: false }
    return light === "words" && typed.preview ? walkSentence(typed.preview, base) : walk(base)
  }, [light, mine.run, typed.preview, base])
  // A choice made in the dialog can move the road to another node of the same step: the dialog goes along.
  const shown = node && !w.lit.some((l) => l.id === node) ? (onRoad(NET, w.lit).find((l) => l.id === node.split(":")[0])?.nodes[0]?.id ?? node) : node
  const openNode = (id: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setNode(id)
  }
  const closeNode = () => {
    setNode(null)
    // A choice in the dialog may have taken that button off the road: then the step the dialog ended on.
    const shownId = shown
    setTimeout(() => (opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>(`[data-net="${shownId}"]`))?.focus(), 0)
  }
  const set = (patch: Partial<Case>) => {
    setScenario(null)
    setBase(settle({ ...base, ...patch }))
  }
  const say = light === "case" ? CASES.find((x) => x.id === scenario)?.say : undefined
  const note = light === "mine" ? mine.note : light === "words" ? typed.note : undefined
  return (
    <div className="flex h-full min-h-0 gap-6">
      <div className="sticky start-0 z-10 flex h-full min-h-0 w-60 shrink-0 flex-col items-start gap-0.5 overflow-y-auto bg-muted pb-2 text-sm text-muted-foreground">
        <LightSelect lang={lang} value={light} onChange={setLight} />
        {light === "mine" ? (
          <RunSelect lang={lang} runs={mine} />
        ) : (
          <NetControls
            lang={lang}
            words={light === "words"}
            c={c}
            scenario={scenario}
            onScenario={(id) => {
              setScenario(id)
              setBase(settle(CASES.find((x) => x.id === id)!.of))
            }}
            set={set}
          />
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {light === "words" && <SentenceBox lang={lang} value={typed.text} onChange={typed.setText} />}
        <div className="flex min-h-0 flex-1 gap-8">
          <NetPanel lang={lang} walk={w} say={say} note={note} onNode={openNode} />
          <div className="h-full shrink-0 overflow-y-auto px-1 pb-2">
            <NetMap lang={lang} walk={w} onNode={openNode} />
          </div>
        </div>
      </div>
      {shown && (
        <NodeDialog
          id={shown}
          walk={w}
          lang={lang}
          onClose={closeNode}
          simulate={light === "mine" ? undefined : <Simulate lang={lang} layer={shown.split(":")[0]!} c={c} set={set} reading={light === "words"} />}
        />
      )}
    </div>
  )
}

function NodeDialog({ id, walk: w, lang, onClose, simulate }: { id: string; walk: Walk; lang: Locale; onClose: () => void; simulate?: React.ReactNode }) {
  const n = NODES.get(id)!
  const layer = NET.findIndex((l) => l.nodes.includes(n))
  const card = CARDS.get(n.card)!
  const detail = CHAT_DETAIL[n.card]!
  const on = w.lit.find((l) => l.id === id)
  const part: Text = { en: `${layer + 1}. ${NET[layer]!.label.en}`, ar: `${layer + 1}. ${NET[layer]!.label.ar}` }
  // Its own name, words and code; the card gives the why, the failure, the switches and the message.
  const note: Text = on ? { en: `${n.does.en} ${on.why.en}`, ar: `${n.does.ar} ${on.why.ar}` } : n.does
  const { refresh } = useModels()
  const lane = id.startsWith("lane:") && id !== "lane:chat" ? id.slice(5) : null
  const step: FlowStep = { kind: "step", text: n.label, note, code: n.code, model: n.model ?? "none" }
  const slots = chatSlots(lang)
  return (
    <StepDialog
      open
      onOpenChange={(o) => !o && onClose()}
      lang={lang}
      step={step}
      part={part}
      detail={detail}
      card={n.card}
      setting={n.where ?? (n.model && MODELS[n.model].control ? copy.real : undefined)}
      control={lane ? <LaneModels isAr={lang === "ar"} only={lane} onSaved={refresh} /> : undefined}
      simulate={simulate}
      message={slots(card, part, detail).message}
      discuss={slots(step, part, detail).discuss}
    />
  )
}
