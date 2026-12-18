"use client"

// docs/net-controls — the selects over the chat network, the home screen's own: the first row says where you are and what you send, the
// second how it runs. They only try things out on the map; nothing is saved and no real chat changes.
import { BlocksIcon, BotIcon, CircleGaugeIcon, CoinsIcon, CpuIcon, DoorOpenIcon, FolderGit2Icon, ListIcon, MoonIcon, PlugZapIcon, RouteIcon, ShieldIcon, TextIcon, WaypointsIcon, type LucideIcon } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { deptIcon, MenuSelect, subIcon } from "../chat/department-select"
import type { Text } from "./config"
import type { Case } from "./net-pure"
import { EFFORT } from "./net-run"
import { LANES } from "./stations/lanes-table"
import { CASES } from "./stations/net-cases"
import { NODES } from "./stations/net-layers"
import { BLOCKS, DEPTS, deptOf } from "./stations/net-scene"

const T = (en: string, ar: string): Text => ({ en, ar })
const same = (s: string): Text => ({ en: s, ar: s })
const copy = {
  mix: T("Your own mix", "تركيبتك"),
  where: T("Where and what", "أين وماذا"),
  how: T("How it runs", "كيف يعمل"),
  scenario: T("Scenario", "السيناريو"),
  dept: T("Department", "القسم"),
  repo: T("Repo", "المستودع"),
  noRepo: T("No repo", "بلا مستودع"),
  sub: T("Sub-department", "القسم الفرعي"),
  noSub: T("Whole department", "القسم كله"),
  block: T("Block", "البلوك"),
  noBlock: T("No block", "بلا بلوك"),
  door: T("Door", "الباب"),
  words: T("The message", "الرسالة"),
  lane: T("Lane", "المسار"),
  noLane: T("No lane", "بلا مسار"),
  route: T("Route", "الطريقة"),
  autoRoute: T("Route: auto", "الطريقة: تلقائي"),
  agent: T("Who runs it", "من ينفّذ"),
  model: T("Model", "النموذج"),
  autoModel: T("Model: auto", "النموذج: تلقائي"),
  effort: T("Effort", "الجهد"),
  autoEffort: T("Effort: auto", "الجهد: تلقائي"),
  pay: T("Pay", "الدفع"),
  long: T("Length", "المدة"),
  record: T("Client record", "سجل عميل"),
  claude: T("Claude", "Claude"),
} as const

const WORDS: [string, Text][] = [
  ["open", T("A clear request", "طلب واضح")],
  ["placed", T("The gate is sure", "البوابة متأكدة")],
  ["loose", T("Few words", "كلمات قليلة")],
  ["several", T("Several jobs", "عدة أعمال")],
  ["formula", T("A ready request", "طلب جاهز")],
  ["skill", T("A typed /skill", "مهارة مكتوبة")],
  ["talk", T("Small talk", "حديث عابر")],
  ["reply", T("A reply", "رد")],
]
const CLAUDE: [string, Text][] = [
  ["ready", T("Claude is ready", "Claude جاهز")],
  ["limit", T("Claude at its limit", "Claude بلغ حدّه")],
  ["mid", T("Limit in the middle", "الحد في المنتصف")],
  ["nohaiku", T("Haiku is down", "Haiku لا يجيب")],
]
const nodes = (layer: string, skip: string[] = []): [string, Text][] => [...NODES.values()].filter((n) => n.id.startsWith(`${layer}:`) && !skip.includes(n.id)).map((n) => [n.id.slice(layer.length + 1), n.label])

type Opt = [string, Text, LucideIcon?]

/** `words`: a typed sentence lights the map, so the gate reads the message and the lane and the scenario is not picked. */
export function NetControls({ lang, c, scenario, onScenario, set, words: reading, lead }: { lang: Locale; c: Case; scenario: string | null; onScenario: (id: string) => void; set: (patch: Partial<Case>) => void; words: boolean; lead: React.ReactNode }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  /** One select: `none` is the row for "nothing picked"; without it one option is always on. */
  const pick = (label: Text, Icon: LucideIcon, options: Opt[], value: string | null, onChange: (v: string | null) => void, more: { none?: Text; unset?: Text; off?: boolean; ltr?: boolean } = {}) => {
    const icon = (I: LucideIcon = Icon) => <I className="size-4 shrink-0" aria-hidden />
    const now = options.find((o) => o[0] === value)
    return (
      <MenuSelect
        key={label.en}
        isAr={isAr}
        label={t(label)}
        icon={icon(now?.[2])}
        options={options.map(([key, text, I]) => ({ key, label: t(text), icon: icon(I), ltr: more.ltr }))}
        value={value}
        onChange={onChange}
        allLabel={t(more.none ?? more.unset ?? label)}
        allIcon={icon()}
        noAll={!more.none}
        disabled={more.off}
        layer={120}
      />
    )
  }
  const d = deptOf(c.dept)
  const row = "flex flex-wrap items-center gap-x-1 gap-y-0.5 text-sm text-muted-foreground"
  // What the road no longer asks: a command and live talk end before the lane, a ready request and a /skill take none.
  const short = c.door === "command" || c.door === "live"
  const noWords = short || c.door === "stage" || c.door === "option" || c.door === "newtab"
  const noLane = noWords || c.long || ["formula", "skill", "talk"].includes(c.words)
  return (
    <div className="flex w-fit max-w-[min(78rem,calc(100vw-4rem))] flex-col gap-1">
      <div role="group" aria-label={t(copy.where)} className={row}>
        {lead}
        {!reading && pick(copy.scenario, ListIcon, CASES.map((x) => [x.id, x.label]), scenario, (v) => v && onScenario(v), { unset: copy.mix })}
        {pick(copy.dept, deptIcon(c.dept), DEPTS.map((x) => [x.id, x.title, deptIcon(x.id)]), c.dept, (v) => v && set({ dept: v }))}
        {pick(copy.repo, FolderGit2Icon, d.repos.map((x) => [x, same(x)]), c.repo, (v) => set({ repo: v, block: null }), { none: copy.noRepo, ltr: true })}
        {pick(copy.sub, subIcon(""), d.subs.map((x) => [x.id, x.title, subIcon(x.id)]), c.sub, (v) => set({ sub: v }), { none: copy.noSub })}
        {pick(copy.block, BlocksIcon, (BLOCKS[c.repo ?? ""] ?? []).map((x) => [x, same(x)]), c.block, (v) => set({ block: v }), { none: copy.noBlock, ltr: true, off: !BLOCKS[c.repo ?? ""] })}
        {pick(copy.door, DoorOpenIcon, nodes("door"), c.door, (v) => v && set({ door: v as Case["door"] }), { off: reading })}
        {pick(copy.words, TextIcon, WORDS, c.first ? c.words : "reply", (v) => v && set(v === "reply" ? { first: false, words: "open" } : { first: true, words: v as Case["words"] }), { off: noWords || reading })}
      </div>
      <div role="group" aria-label={t(copy.how)} className={row}>
        {pick(copy.lane, RouteIcon, LANES.filter((l) => l.id !== "chat").map((l) => [l.id, l.label]), c.lane, (v) => set({ lane: v, laneRead: false }), { none: copy.noLane, off: noLane || reading })}
        {pick(copy.route, WaypointsIcon, nodes("route", c.dept === "video" ? [] : ["route:workflow"]), c.route, (v) => set({ route: v as Case["route"] }), { none: copy.autoRoute, off: short })}
        {pick(copy.agent, BotIcon, [["kun", T("Kun, on Claude", "كُن على Claude")], ...nodes("who", ["who:claude", "who:free"])], c.agent, (v) => v && set({ agent: v as Case["agent"] }), { off: short })}
        {pick(copy.model, CpuIcon, nodes("model", ["model:own"]), c.model, (v) => set({ model: v as Case["model"] }), { none: copy.autoModel, off: short || c.agent !== "kun" || c.free })}
        {pick(copy.effort, CircleGaugeIcon, Object.entries(EFFORT).map(([k, v]) => [k, v]), c.effort, (v) => set({ effort: v as Case["effort"] }), { none: copy.autoEffort, off: short || c.agent !== "kun" || c.free })}
        {pick(copy.pay, CoinsIcon, nodes("pay", ["pay:long"]), c.free ? "free" : "plan", (v) => set({ free: v === "free" }), { off: short || c.agent !== "kun" })}
        {pick(copy.long, MoonIcon, [["one", T("One run", "مرة واحدة")], ["long", T("Long", "طويل")]], c.long ? "long" : "one", (v) => set({ long: v === "long" }), { off: noWords || c.agent !== "kun" })}
        {pick(copy.record, ShieldIcon, [["no", T("No client record", "بلا سجل عميل")], ["yes", T("Client record", "سجل عميل")]], c.record ? "yes" : "no", (v) => set({ record: v === "yes" }), { off: short })}
        {pick(copy.claude, PlugZapIcon, CLAUDE, !c.haiku ? "nohaiku" : c.claude, (v) => v && set(v === "nohaiku" ? { haiku: false, claude: "ready" } : { haiku: true, claude: v as Case["claude"] }))}
      </div>
    </div>
  )
}
