"use client"

// docs/net-simulate — the selects inside a step's dialog on the chat network: the choices that decide this step, to try the message
// another way. `STEP_PICKS` says which step holds which; net-pure.test.ts checks that every one can be reached from any road it changes.
// The map follows at once; nothing is saved and no real chat changes.
import { AtSignIcon, BotIcon, CircleGaugeIcon, CoinsIcon, CpuIcon, MoonIcon, PlugZapIcon, RouteIcon, SparklesIcon, TextIcon, WaypointsIcon } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { using } from "./net-controls"
import type { Case } from "./net-pure"
import { EFFORT } from "./net-run"
import { nodes, Pick, T, type Opt, type SetCase } from "./net-select"
import { isOff, picksAt, type PickId } from "./net-steps"
import { LANES } from "./stations/lanes-table"
import { Section } from "./step-dialog"

const copy = {
  title: T("Try it another way", "جرّبها بطريقة أخرى"),
  note: T("The map follows at once. Your real chats and settings stay as they are.", "تتبعك الخريطة فوراً. وتبقى محادثاتك وإعداداتك الحقيقية كما هي."),
  words: T("The message", "الرسالة"),
  lane: T("Lane", "المسار"),
  noLane: T("No lane", "بلا مسار"),
  route: T("Route", "الطريقة"),
  agent: T("Who runs it", "من ينفّذ"),
  model: T("Model", "النموذج"),
  effort: T("Effort", "الجهد"),
  auto: T("Automatic", "تلقائي"),
  pay: T("Pay", "الدفع"),
  long: T("Length", "المدة"),
  claude: T("Claude", "Claude"),
  at: T("@ a file", "@ ملف"),
  refine: T("Refine", "التحسين"),
}
const WORDS: Opt[] = [
  ["open", T("A clear request", "طلب واضح")],
  ["placed", T("The gate is sure", "البوابة متأكدة")],
  ["loose", T("Few words", "كلمات قليلة")],
  ["several", T("Several jobs", "عدة أعمال")],
  ["formula", T("A ready request", "طلب جاهز")],
  ["skill", T("A typed /skill", "مهارة مكتوبة")],
  ["talk", T("Small talk", "حديث عابر")],
  ["reply", T("A reply", "رد")],
]
const CLAUDE: Opt[] = [
  ["ready", T("Claude is ready", "Claude جاهز")],
  ["limit", T("Claude at its limit", "Claude بلغ حدّه")],
  ["mid", T("Limit in the middle", "الحد في المنتصف")],
  ["nohaiku", T("Haiku is down", "Haiku لا يجيب")],
]
const YES: Opt[] = [["no", T("No", "لا")], ["yes", T("Yes", "نعم")]]

/** `reading`: a typed sentence lights the map, so the gate itself reads the message and the lane. */
export function Simulate({ lang, layer, c, set, reading }: { lang: Locale; layer: string; c: Case; set: SetCase; reading: boolean }) {
  const t = tr(lang === "ar")
  const ids = picksAt(layer)
  if (!ids.length) return null
  const use = (id: string) => ({ options: YES, value: c.uses.includes(id) ? "yes" : "no", onChange: (v: string | null) => set({ uses: using(c, id, v === "yes") }) })
  const draw: Record<PickId, Omit<React.ComponentProps<typeof Pick>, "lang" | "off" | "named">> = {
    words: { label: copy.words, icon: TextIcon, options: WORDS, value: c.first ? c.words : "reply", onChange: (v) => v && set(v === "reply" ? { first: false, words: "open" } : { first: true, words: v as Case["words"] }) },
    lane: { label: copy.lane, icon: RouteIcon, options: LANES.filter((l) => l.id !== "chat").map((l): Opt => [l.id, l.label]), value: c.lane, onChange: (v) => set({ lane: v, laneRead: false }), none: copy.noLane },
    route: { label: copy.route, icon: WaypointsIcon, options: nodes("route", c.dept === "video" ? [] : ["route:workflow"]), value: c.route, onChange: (v) => set({ route: v as Case["route"] }), none: copy.auto },
    agent: { label: copy.agent, icon: BotIcon, options: [["kun", T("Kun, on Claude", "كُن على Claude")], ...nodes("who", ["who:claude", "who:free"])], value: c.agent, onChange: (v) => v && set({ agent: v as Case["agent"] }) },
    model: { label: copy.model, icon: CpuIcon, options: nodes("model", ["model:own"]), value: c.model, onChange: (v) => set({ model: v as Case["model"] }), none: copy.auto },
    effort: { label: copy.effort, icon: CircleGaugeIcon, options: Object.entries(EFFORT), value: c.effort, onChange: (v) => set({ effort: v as Case["effort"] }), none: copy.auto },
    pay: { label: copy.pay, icon: CoinsIcon, options: nodes("pay", ["pay:long"]), value: c.free ? "free" : "plan", onChange: (v) => set({ free: v === "free" }) },
    long: { label: copy.long, icon: MoonIcon, options: [["one", T("One run", "مرة واحدة")], ["long", T("Long", "طويل")]], value: c.long ? "long" : "one", onChange: (v) => set({ long: v === "long" }) },
    claude: { label: copy.claude, icon: PlugZapIcon, options: CLAUDE, value: !c.haiku ? "nohaiku" : c.claude, onChange: (v) => v && set(v === "nohaiku" ? { haiku: false, claude: "ready" } : { haiku: true, claude: v as Case["claude"] }) },
    at: { label: copy.at, icon: AtSignIcon, ...use("write:at") },
    refine: { label: copy.refine, icon: SparklesIcon, ...use("write:refine") },
  }
  return (
    <Section title={t(copy.title)}>
      <div className="flex flex-col items-start gap-1 text-sm">
        {ids.map((id) => (
          <Pick key={id} lang={lang} {...draw[id]} off={isOff(id, c, reading)} named />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t(copy.note)}</p>
    </Section>
  )
}
