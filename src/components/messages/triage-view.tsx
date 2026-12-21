"use client"

// What the triage says about the open message or a row: a small label, and in the reader the way to the CRM record.
import { ExternalLink } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { openUrl } from "../sales/actions"
import { copy } from "./config"
import { errorText } from "./words"
import type { TriageItem } from "./types"

/** The job's words for a draft answer that is in Drafts (`pending` is one it has not made yet). */
const WAITING = new Set(["created", "existing"])

/** The job's labels as a person reads them; a label not listed shows as it is. */
const LABELS: Record<string, { en: string; ar: string }> = {
  "school-reply": { en: "School reply", ar: "ردّ مدرسة" },
  lead: { en: "Lead", ar: "عميل محتمل" },
  support: { en: "Support", ar: "دعم" },
  funding: { en: "Funding", ar: "تمويل" },
  opportunity: { en: "Opportunity", ar: "فرصة" },
  admin: { en: "Admin", ar: "إداري" },
  junk: { en: "Junk", ar: "غير مهم" },
}

/** The label on a list row; a message that needs an answer says so when the writer gave it no label. */
export function TriageChip({ item, isAr, on }: { item: TriageItem; isAr: boolean; on: boolean }) {
  const t = tr(isAr)
  const known = LABELS[item.label]
  const text = known ? t(known) : item.label || (item.needsAnswer ? t(copy.needsAnswer) : "")
  if (!text) return null
  return (
    <span className={cn("rounded-full px-1.5 text-[11px] leading-5", on ? "bg-white/20" : item.needsAnswer ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground")} dir="auto">
      {text}
    </span>
  )
}

/** In the reader: the label, whether it needs an answer, a draft that waits, and the link to the school's CRM record. */
export function TriageLine({ item, isAr, onError }: { item: TriageItem; isAr: boolean; onError: (text: string) => void }) {
  const t = tr(isAr)
  const crm = item.crmUrl
  return (
    <div className="bg-muted/50 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-sm">
      <TriageChip item={item} isAr={isAr} on={false} />
      {item.label && item.needsAnswer && <span className="text-muted-foreground">{t(copy.needsAnswer)}</span>}
      {item.draft && WAITING.has(item.draft.toLowerCase()) && <span className="text-muted-foreground">{t(copy.draftWaits)}</span>}
      {crm && (
        <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={() => void openUrl(crm).catch((e) => onError(t(errorText(e))))}>
          <ExternalLink aria-hidden />
          {t(copy.crmRecord)}
        </Button>
      )}
    </div>
  )
}
