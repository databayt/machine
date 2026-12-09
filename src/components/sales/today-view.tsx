"use client"

// sales — Today: one compact row per school to follow up, with WhatsApp, the draft and the three hands.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted, Pill, type T } from "../support/parts"
import { copy } from "./config"
import { AsOf } from "./parts"
import { DraftViewer, RowActions, type StartFormula } from "./row-actions"
import { errorText, schoolName } from "./show"
import type { Owner } from "./owners"
import type { Today, TodayRow as TodayRowData } from "./types"
import { useSend } from "./use-send"
import type { useMine } from "./use-sales"

const lt = (isAr: boolean) => (en: string, ar: string) => (isAr ? ar : en)

/** The Mine toggle, and when this login names no CRM member, the one-time "I am…" pick (remembered on this machine). */
function MineBar({ mine, t }: { mine: Mine; t: T }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Pill onClick={() => mine.setActive(!mine.active)}>
        <span className={cn(mine.active && "font-medium")}>{mine.active ? t(copy.mine) : t(copy.everyone)}</span>
      </Pill>
      {mine.active && mine.needsPick && !mine.ownerId ? (
        <select
          aria-label={t(copy.whoAmI)}
          value={mine.picked ?? ""}
          onChange={(e) => mine.pick(e.target.value)}
          className="bg-muted text-muted-foreground h-7 rounded-full px-3 text-xs outline-none"
        >
          <option value="">{t(copy.whoAmI)}</option>
          {mine.owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  )
}

type Mine = ReturnType<typeof useMine>

export function TodayView({ today, names, owners, mine, namesError, lang, onChange, onFormula }: { today: Today; names: Record<string, string>; owners: Record<string, Owner>; mine: Mine; namesError?: string | null; lang: Locale; onChange: () => void; onFormula?: StartFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const rows = mine.filter(today.rows)
  return (
    <div className="flex flex-col gap-2">
      {mine.owners.length > 1 ? <MineBar mine={mine} t={t} /> : null}
      {rows.length === 0 ? <Muted>{t(copy.noToday)}</Muted> : null}
      {namesError && rows.length > 0 ? (
        <p dir="auto" className="text-muted-foreground text-xs">
          {t(copy.namesFailed)} {errorText(namesError)}
        </p>
      ) : null}
      <PeopleList rows={rows} names={names} owners={owners} lang={lang} onChange={onChange} onFormula={onFormula} />
      <AsOf iso={today.asOf} t={t} />
    </div>
  )
}

/** One compact row per school, hairlines between: the list stays short enough for the menu. */
export function PeopleList({ rows, names, owners, lang, onChange, onFormula }: { rows: TodayRowData[]; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void; onFormula?: StartFormula }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const pick = lt(isAr)
  return (
    <ul className="divide-foreground/10 flex flex-col divide-y">
      {rows.map((r) => {
        const why = pick(r.whyEn, r.whyAr) || pick(r.whyAr, r.whyEn)
        return (
          <li key={`${r.kind}:${r.companyId}`} className="py-2 first:pt-0 last:pb-0">
            <TodayRow
              name={schoolName(names[r.companyId] ?? "", t(copy.fromChat)) || t(copy.unnamed)}
              named={!!names[r.companyId]}
              line={todoLine(r.kind, r.stage, why, t)}
              why={why}
              owner={owners[r.companyId]?.name || t(copy.noOwner)}
              companyId={r.companyId}
              isDraft={r.kind === "draft"}
              t={t}
              onChange={onChange}
              onFormula={onFormula}
            />
          </li>
        )
      })}
    </ul>
  )
}

/** "On trial · Next step 23 days late": the stage, then what to do. A worked school says what the CRM knows about its next step. */
function todoLine(kind: string, stage: string, why: string, t: T): string {
  const stageWord = copy.stageWords[stage.toLowerCase() as keyof typeof copy.stageWords]
  const todo = copy.todo[kind as keyof typeof copy.todo]
  return [stageWord ? t(stageWord) : "", kind === "warm" && why ? why : todo ? t(todo) : ""].filter(Boolean).join(" · ")
}

/** Name over what to do, and on the same line WhatsApp (then Mark sent), the draft, and ⋯ for the three hands. */
function TodayRow({ name, named, line, why, owner, companyId, isDraft, t, onChange, onFormula }: { name: string; named: boolean; line: string; why: string; owner: string; companyId: string; isDraft: boolean; t: T; onChange: () => void; onFormula?: StartFormula }) {
  const send = useSend(companyId, t, onChange)
  const body = (draftButton: React.ReactNode, draftPanel: React.ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1" title={why || undefined}>
          <p className={cn("truncate text-sm", named ? "font-medium" : "text-muted-foreground")}>
            <bdi>{name}</bdi>
          </p>
          <p dir="auto" className="text-muted-foreground truncate text-xs">
            {[line || why, owner].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {send.button}
          {draftButton}
          <RowActions companyId={companyId} t={t} size="menu" onChange={onChange} onFormula={onFormula} />
        </div>
      </div>
      {send.status}
      {draftPanel}
    </div>
  )
  return isDraft ? <DraftViewer companyId={companyId} t={t} render={body} /> : body(null, null)
}
