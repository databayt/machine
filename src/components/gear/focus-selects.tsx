"use client"

// gear/focus-selects — the sub-department and block selects that lead the first row of the gear panel.
import { BoxIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { MenuSelect, subIcon } from "../chat/department-select"
import type { GearFocus, L } from "./pure"

const copy = {
  focus: { en: "Focus", ar: "التركيز" },
  sub: { en: "Sub-department", ar: "القسم الفرعي" },
  block: { en: "Block", ar: "الكتلة" },
  allOf: { en: "All of {dept}", ar: "كل {dept}" },
  allBlocks: { en: "All", ar: "الكل" },
}

/** The first row on its own: the selects, flush with the panel's edges, when there are no tabs to share it with. */
export function FocusRow({ isAr, children }: { isAr: boolean; children: React.ReactNode }) {
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="mx-1 mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-border/60 pt-2 font-sans text-sm">
      {children}
    </div>
  )
}

/**
 * `▣ Sub ▾  ▣ Block ▾`: where the person's work is aimed, as the start of the first row. Its picks re-rank the home at
 * once. The row has no padding, so the first select is pulled back by its own padding to put its icon on the edge.
 * `display: contents` keeps the group (and its aria-label) out of the row's layout.
 */
export function FocusSelects({ focus, lang, busy }: { focus: GearFocus; lang: Locale; busy: boolean }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const l = (x: L) => (isAr ? x.ar : x.en)
  const all = t(copy.allOf).replace("{dept}", l(focus.deptTitle))
  const hasSub = focus.subs.length > 0
  const CurrentSub = subIcon(focus.sub)
  return (
    <div role="group" aria-label={t(copy.focus)} className="contents">
      {hasSub && (
        <MenuSelect
          isAr={isAr}
          label={t(copy.sub)}
          icon={<CurrentSub className="size-4 shrink-0" aria-hidden />}
          allIcon={<CurrentSub className="size-4 shrink-0" aria-hidden />}
          options={focus.subs.map((x) => {
            const Icon = subIcon(x.name)
            return { key: x.name, label: l(x.title), icon: <Icon className="size-4" aria-hidden /> }
          })}
          value={focus.sub || focus.defaultSub}
          onChange={(k) => focus.onSub(k ?? "")}
          allLabel={all}
          noAll={focus.defaultSub !== null}
          disabled={busy}
          className={cn("-ms-2", focus.blocks.length > 0 ? null : "me-3")}
        />
      )}
      {focus.blocks.length > 0 && (
        <MenuSelect
          isAr={isAr}
          label={t(copy.block)}
          icon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
          allIcon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
          options={focus.blocks.map((b) => ({ key: b, label: b, ltr: true, icon: <BoxIcon className="size-4" aria-hidden /> }))}
          value={focus.block || null}
          onChange={(k) => focus.onBlock(k ?? "")}
          allLabel={t(copy.allBlocks)}
          disabled={busy}
          className={cn("me-3", hasSub ? null : "-ms-2")}
        />
      )}
    </div>
  )
}
