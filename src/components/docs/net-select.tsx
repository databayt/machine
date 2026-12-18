"use client"

// docs/net-select — one select of the chat network, the home screen's own (chat/department-select.tsx), and what the column and the step
// dialogs share: the message's kinds, Claude's state and the nodes of a layer as options.
import type { LucideIcon } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { MenuSelect } from "../chat/department-select"
import type { Text } from "./config"
import type { Case } from "./net-pure"
import { NODES } from "./stations/net-layers"

export type Opt = [string, Text, LucideIcon?]
/** Changes the message on the map. Nothing is saved and no real chat changes. */
export type SetCase = (patch: Partial<Case>) => void

export const T = (en: string, ar: string): Text => ({ en, ar })
export const same = (s: string): Text => ({ en: s, ar: s })
export const nodes = (layer: string, skip: string[] = []): Opt[] => [...NODES.values()].filter((n) => n.id.startsWith(`${layer}:`) && !skip.includes(n.id)).map((n) => [n.id.slice(layer.length + 1), n.label])

interface PickProps {
  lang: Locale
  label: Text
  icon: LucideIcon
  options: Opt[]
  value: string | null
  onChange: (v: string | null) => void
  /** The row for "nothing picked"; without it one option is always on. */
  none?: Text
  /** What an unset select says when it has no such row. */
  unset?: Text
  off?: boolean
  ltr?: boolean
  /** The label stands before the select, where its value alone would not say what it is. */
  named?: boolean
}

export function Pick({ lang, label, icon: Icon, options, value, onChange, none, unset, off, ltr, named }: PickProps) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const draw = (I: LucideIcon = Icon) => <I className="size-4 shrink-0" aria-hidden />
  const select = (
    <MenuSelect
      isAr={isAr}
      label={t(label)}
      icon={draw(options.find((o) => o[0] === value)?.[2])}
      options={options.map(([key, text, I]) => ({ key, label: t(text), icon: draw(I), ltr }))}
      value={value}
      onChange={onChange}
      allLabel={t(none ?? unset ?? label)}
      allIcon={draw()}
      noAll={!none}
      disabled={off}
      className="max-w-full"
      layer={120}
    />
  )
  if (!named) return select
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="w-20 shrink-0 truncate text-xs text-muted-foreground">{t(label)}</span>
      {select}
    </div>
  )
}
