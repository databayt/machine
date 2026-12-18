"use client"

// docs/net-controls — the column beside the chat network: where you stand (department, repo, sub-department, block), what you tap or open
// there (quick action, tab and its choices) and how the message comes in. Every other choice is in the dialog of its step
// (net-simulate.tsx). They only try things out on the map; nothing is saved and no real chat changes.
import { BlocksIcon, DoorOpenIcon, FolderGit2Icon, ListIcon, PanelTopIcon, PlusIcon, SlidersHorizontalIcon, ZapIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { listBlocks } from "../chat/actions"
import { deptIcon, subIcon } from "../chat/department-select"
import type { Text } from "./config"
import { actionsAt, choiceOf, tabOf, tabsAt } from "./net-offers"
import type { Case, Door } from "./net-pure"
import { nodes, Pick, same, T, type SetCase } from "./net-select"
import { CASES } from "./stations/net-cases"
import { BLOCKS, DEPTS, deptOf } from "./stations/net-scene"

const copy = {
  scenario: T("Scenario", "السيناريو"),
  mix: T("Your own mix", "تركيبتك"),
  where: T("Where you are", "أين أنت"),
  dept: T("Department", "القسم"),
  repo: T("Repo", "المستودع"),
  noRepo: T("No repo", "بلا مستودع"),
  sub: T("Sub-department", "القسم الفرعي"),
  noSub: T("Whole department", "القسم كله"),
  block: T("Block", "البلوك"),
  noBlock: T("No block", "بلا بلوك"),
  action: T("Quick action", "إجراء سريع"),
  noAction: T("No quick action", "بلا إجراء سريع"),
  controls: T("Controls and tabs", "أدوات التحكم والتبويبات"),
  door: T("How it comes in", "كيف تدخل"),
  add: T("The + menu", "قائمة +"),
  noAdd: T("Nothing attached", "بلا مرفقات"),
  file: T("A file or link", "ملف أو رابط"),
  record: T("Client record", "سجل عميل"),
  tab: T("Tab", "التبويب"),
  noTab: T("No tab open", "لا تبويب مفتوح"),
}

/** A repo's blocks: the real list in the app, a few of them in a browser. */
function useBlocks(repo: string | null): string[] {
  const [got, setGot] = useState<{ repo: string; names: string[] } | null>(null)
  useEffect(() => {
    if (!repo) return
    let live = true
    listBlocks(repo).then(
      (list) => live && setGot({ repo, names: list.map((b) => b.name) }),
      () => {},
    )
    return () => {
      live = false
    }
  }, [repo])
  const own = got && got.repo === repo ? got.names : []
  return own.length ? own : (BLOCKS[repo ?? ""] ?? [])
}

/** `uses` with `id` in it or out of it. */
export const using = (c: Case, id: string, on: boolean): string[] => [...c.uses.filter((u) => u !== id), ...(on ? [id] : [])]

interface ControlsProps {
  lang: Locale
  c: Case
  scenario: string | null
  onScenario: (id: string) => void
  set: SetCase
  /** A typed sentence lights the map: the gate reads how it comes in, and no scenario or quick action is picked. */
  words: boolean
}

export function NetControls({ lang, c, scenario, onScenario, set, words }: ControlsProps) {
  const t = tr(lang === "ar")
  const d = deptOf(c.dept)
  const blocks = useBlocks(c.repo)
  const actions = actionsAt(c)
  const tabs = tabsAt(c)
  const tab = tabOf(c)
  const group = (label: Text, children: React.ReactNode) => (
    <div role="group" aria-label={t(label)} className="flex flex-col items-start gap-0.5">
      <p className="px-2 pt-2 text-xs font-semibold text-foreground">{t(label)}</p>
      {children}
    </div>
  )
  /** A tab with choices writes the request; a tab that shows a list, or none, leaves the door as it is. */
  const openTab = (id: string | null) => {
    const chosen = tabs.find((x) => x.id === id)
    const door: Door = chosen?.groups.length && !words ? "newtab" : c.door === "newtab" ? "type" : c.door
    set({ tab: id, picks: {}, door, ...(c.door === "newtab" && door === "type" ? { words: "open" as const } : {}) })
  }
  const enter = (door: Door) => set({ door, ...(c.words === "formula" && (c.door === "option" || c.door === "newtab") ? { words: "open" as const } : {}) })
  return (
    <>
      {!words && <Pick lang={lang} label={copy.scenario} icon={ListIcon} options={CASES.map((x) => [x.id, x.label])} value={scenario} onChange={(v) => v && onScenario(v)} unset={copy.mix} />}
      {group(
        copy.where,
        <>
          <Pick lang={lang} label={copy.dept} icon={deptIcon(c.dept)} options={DEPTS.map((x) => [x.id, x.title, deptIcon(x.id)])} value={c.dept} onChange={(v) => v && set({ dept: v })} />
          <Pick lang={lang} label={copy.repo} icon={FolderGit2Icon} options={d.repos.map((x) => [x, same(x)])} value={c.repo} onChange={(v) => set({ repo: v, block: null })} none={copy.noRepo} ltr />
          <Pick lang={lang} label={copy.sub} icon={subIcon("")} options={d.subs.map((x) => [x.id, x.title, subIcon(x.id)])} value={c.sub} onChange={(v) => set({ sub: v })} none={copy.noSub} />
          <Pick lang={lang} label={copy.block} icon={BlocksIcon} options={blocks.map((x) => [x, same(x)])} value={c.block} onChange={(v) => set({ block: v })} none={copy.noBlock} ltr off={!blocks.length} />
          {!words && <Pick lang={lang} label={copy.action} icon={ZapIcon} options={actions.map((a) => [a.id, a.label])} value={c.action} onChange={(v) => (v ? set({ action: v, door: "option", lane: null, laneRead: false, route: null }) : enter("type"))} none={copy.noAction} off={!actions.length} />}
        </>,
      )}
      {group(
        copy.controls,
        <>
          <Pick lang={lang} label={copy.door} icon={DoorOpenIcon} options={nodes("door")} value={c.door} onChange={(v) => v && enter(v as Door)} off={words} />
          <Pick
            lang={lang}
            label={copy.add}
            icon={PlusIcon}
            options={[["file", copy.file], ["record", copy.record]]}
            value={c.record ? "record" : c.uses.includes("scene:attach") ? "file" : null}
            onChange={(v) => set({ record: v === "record", uses: using(c, "scene:attach", v === "file") })}
            none={copy.noAdd}
          />
          <Pick lang={lang} label={copy.tab} icon={PanelTopIcon} options={tabs.map((x) => [x.id, x.label])} value={c.tab} onChange={openTab} none={copy.noTab} off={!tabs.length} />
          {tab?.groups.map((g) => (
            <div key={g.key} className="ps-2">
              <Pick lang={lang} label={g.label} icon={SlidersHorizontalIcon} options={g.options.map((o) => [o.id, o.label])} value={choiceOf(c, g)} onChange={(v) => v && set({ picks: { ...c.picks, [g.key]: v } })} named />
            </div>
          ))}
        </>,
      )}
    </>
  )
}
