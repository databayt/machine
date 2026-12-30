"use client"

// meeting — one agreed task in the list: whether it is filed, its title, and where it goes. Once filed it is its issue's address.
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"

import { tr } from "../chat/config"
import { Address } from "../ending/card"
import { shortLink } from "../ending/config"
import { agreedCopy as copy } from "./agreed-config"
import type { AgreedPlan, AgreedTask } from "./types"

export interface Row {
  task: AgreedTask
  on: boolean
  url: string | null
  error: string | null
}

const PRIORITIES = ["P0", "P1", "P2", "P3"]

export function AgreedRow({ row, plan, isAr, disabled, onChange }: { row: Row; plan: AgreedPlan; isAr: boolean; disabled: boolean; onChange: (part: Partial<Row>) => void }) {
  const t = tr(isAr)
  const { task } = row
  const set = (part: Partial<AgreedTask>) => onChange({ task: { ...task, ...part } })
  const off = disabled || !row.on
  const problem = row.error && (
    <p role="alert" dir="auto" className="text-destructive text-xs">
      {row.error}
    </p>
  )
  if (row.url)
    return (
      <li className="flex flex-col gap-1 text-sm">
        <span dir="auto">{task.title}</span>
        <Address url={row.url}>{shortLink(row.url)}</Address>
        {problem}
      </li>
    )
  return (
    <li className="flex items-start gap-3">
      <input type="checkbox" className="mt-3" aria-label={t(copy.include)} checked={row.on} disabled={disabled} onChange={(e) => onChange({ on: e.target.checked })} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Input dir="auto" aria-label={t(copy.taskTitle)} value={task.title} maxLength={200} disabled={off} onChange={(e) => set({ title: e.target.value })} />
        <div className="flex flex-wrap gap-2">
          <NativeSelect size="sm" aria-label={t(copy.owner)} value={task.owner} disabled={off} onChange={(e) => set({ owner: e.target.value })}>
            {plan.owners.map((o) => (
              <NativeSelectOption key={o.login} value={o.login}>
                {o.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect size="sm" aria-label={t(copy.sub)} value={task.sub} disabled={off} onChange={(e) => set({ sub: e.target.value })}>
            {plan.subs.map((s) => (
              <NativeSelectOption key={s.path} value={s.name}>
                {isAr ? s.titleAr : s.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect size="sm" aria-label={t(copy.repo)} value={task.repo} disabled={off} onChange={(e) => set({ repo: e.target.value })}>
            {plan.repos.map((r) => (
              <NativeSelectOption key={r} value={r}>
                {r}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect size="sm" aria-label={t(copy.priority)} value={task.priority} disabled={off} onChange={(e) => set({ priority: e.target.value })}>
            {PRIORITIES.map((p) => (
              <NativeSelectOption key={p} value={p}>
                {p}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {problem}
      </div>
    </li>
  )
}
