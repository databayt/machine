"use client"

// sales — one record of the CRM board on one line: name over `line · owner`, the stage select, WhatsApp and ⋯.
import { MoreHorizontalIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

import { ErrorLine, useAction, type T } from "../support/parts"
import { crmWhatsapp, logTouch } from "./actions"
import { canEditPhone, stageOptions } from "./board"
import { copy } from "./config"
import { WhatsappIcon } from "./parts"
import { FormulaItems, type StartFormula } from "./row-actions"
import { schoolName } from "./show"
import type { CrmList, CrmRecord } from "./types"

export function RecordRow({ rec, repo, sub, list, t, word, onPick, onAsk, onPaid, onChange, onFormula }: { rec: CrmRecord; repo: string; sub: string; list: CrmList; t: T; word: (s: string) => string; onPick: (stage: string) => void; onAsk: (kind: "note" | "owner" | "phone") => void; onPaid: () => void; onChange: () => void; onFormula?: StartFormula }) {
  const wa = useAction()
  const hand = useAction()
  const sub2 = [rec.line, rec.owner].filter(Boolean).join(" · ")
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          {/* <bdi>: an Arabic name keeps its own order and still starts at the row's edge in the English app. */}
          <p className="truncate text-sm font-medium">
            <bdi>{schoolName(rec.name, t(copy.fromChat)) || t(copy.noName)}</bdi>
          </p>
          {sub2 ? (
            <p className="text-muted-foreground truncate text-xs">
              <bdi>{sub2}</bdi>
            </p>
          ) : null}
        </div>
        <select aria-label={t(copy.stage)} value={rec.stage} onChange={(e) => onPick(e.target.value)} className="bg-muted text-muted-foreground h-7 max-w-[8.5rem] shrink-0 rounded-full px-2 text-xs outline-none">
          {stageOptions(list.stages, rec.stage).map((s) => (
            <option key={s} value={s}>
              {word(s)}
            </option>
          ))}
        </select>
        <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" aria-label={t(copy.openWhatsapp)} title={t(copy.openWhatsapp)} disabled={wa.busy} onClick={() => void wa.run(() => crmWhatsapp(repo, sub, rec.id))}>
          <WhatsappIcon className="size-[18px]" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" disabled={hand.busy} aria-label={t(copy.more)} title={t(copy.more)}>
              <MoreHorizontalIcon className="size-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[120]">
            <DropdownMenuItem onSelect={() => onAsk("note")}>{t(copy.note)}</DropdownMenuItem>
            {list.canOwn && list.members.length > 0 ? <DropdownMenuItem onSelect={() => onAsk("owner")}>{t(copy.owner)}</DropdownMenuItem> : null}
            {canEditPhone(repo, sub) ? <DropdownMenuItem onSelect={() => onAsk("phone")}>{t(copy.phone)}</DropdownMenuItem> : null}
            {repo === "hogwarts" ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void hand.run(async () => { await logTouch(rec.id, "replied"); onChange() })}>{t(copy.markReplied)}</DropdownMenuItem>
                <DropdownMenuItem onSelect={onPaid}>{t(copy.markPaid)}</DropdownMenuItem>
                <FormulaItems companyId={rec.id} t={t} onFormula={onFormula} />
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ErrorLine error={wa.error ?? hand.error} />
    </div>
  )
}
