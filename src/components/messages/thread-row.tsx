"use client"

// One conversation in the list: the blue unread dot in the gutter, the sender, the mailbox and time at the end, the subject and two
// lines of snippet, and the chips that say why it needs you or which department and repo it belongs to.
import { Paperclip } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { copy, MAILBOXES } from "./config"
import type { Class, Focus } from "./context"
import type { MailContext } from "./list"
import { rowKey } from "./route"
import { ROW } from "./styles"
import { TriageChip } from "./triage-view"
import type { MailRow, Thread, TriageItem } from "./types"
import { whenShort, who } from "./words"

export function ThreadRow({
  th,
  focus,
  c,
  triage,
  lang,
  now,
  isSent,
  showBox,
  selected,
  depts,
  onOpen,
  onWarm,
}: {
  th: Thread
  focus?: Focus
  /** Its department and repo, shown only where the list tags rows. */
  c: Class | null
  /** What the mail triage says about it, when it says anything. */
  triage?: TriageItem | null
  lang: Locale
  now: number
  isSent: boolean
  showBox: boolean
  selected: { address: string; folder: string; uid: number } | null
  depts: MailContext["depts"] | undefined
  onOpen: (row: MailRow, thread: MailRow[]) => void
  /** The pointer or focus rests on the row: the list may warm its body. */
  onWarm?: (row: MailRow) => void
}) {
  const t = tr(lang === "ar")
  const boxLabel = (address: string) => t(copy[MAILBOXES.find((m) => m.address === address)?.role === "sales" ? "sales" : "general"])
  const deptTitle = (name: string) => {
    const d = depts?.find((x) => x.name === name)
    return d ? t(d.title) : name
  }
  const m = th.latest
  const other = isSent ? m.to[0] : m.from
  const unread = th.unread > 0 && !isSent
  const on = !!selected && th.items.some((x) => rowKey(x.address, x.folder, x.uid) === rowKey(selected.address, selected.folder, selected.uid))
  const muted = on ? "text-white/80" : "text-muted-foreground"
  const chip = cn("rounded-full px-1.5 text-[11px] leading-5", on ? "bg-white/20" : "bg-muted text-muted-foreground")
  const hasChips = !!focus || !!c?.dept || !!c?.repo || !!triage
  return (
    <li className={ROW.item}>
      <button
        type="button"
        aria-current={on ? "true" : undefined}
        onClick={() => onOpen(m, th.items)}
        onMouseEnter={() => onWarm?.(m)}
        onFocus={() => onWarm?.(m)}
        className={cn(ROW.button, "text-start transition-colors", on ? "bg-blue-500 text-white dark:bg-blue-600" : "hover:bg-muted/60")}
      >
        <span aria-hidden className={cn(ROW.dot, unread ? (on ? "bg-white" : "bg-blue-500") : "bg-transparent")} />
        <span className={ROW.col}>
          <span className={cn(ROW.line, "gap-2")}>
            <span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "font-bold" : "font-semibold")} dir="auto">
              <bdi>{who(other, t(copy.unknownSender))}</bdi>
            </span>
            {th.items.length > 1 && <span className={cn("shrink-0 rounded-full px-1.5 text-xs", on ? "bg-white/20" : "bg-muted text-muted-foreground")}>{th.items.length}</span>}
            <span className={cn("flex shrink-0 items-center gap-1 text-xs", muted)}>
              {showBox && <span>{boxLabel(m.address)} ·</span>}
              <span>{whenShort(m.date, now, lang)}</span>
            </span>
          </span>
          <span className={cn(ROW.line, "gap-1 text-sm")}>
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {m.subject || t(copy.noSubject)}
            </span>
            {th.hasAttachments && <Paperclip aria-label={t(copy.hasAttachment)} className={cn("size-3.5 shrink-0", muted)} />}
          </span>
          {m.snippet && (
            <span className={cn("line-clamp-2 text-sm", muted)} dir="auto">
              {m.snippet}
            </span>
          )}
          {hasChips && (
            <span className="mt-0.5 flex flex-wrap items-center gap-1">
              {triage && <TriageChip item={triage} isAr={lang === "ar"} on={on} />}
              {focus?.reasons.map((r) => (
                <span key={r} className={chip}>
                  {r === "sprint" && focus.issue ? <bdi dir="ltr">{`#${focus.issue.split("#").pop()} · `}</bdi> : null}
                  {t(r === "waiting" ? copy.chipWaiting : r === "sprint" ? copy.chipSprint : r === "known" ? copy.chipKnown : copy.chipMoney)}
                </span>
              ))}
              {c?.dept && <span className={chip}>{deptTitle(c.dept)}</span>}
              {c?.repo && (
                <span className={chip} dir="ltr">
                  {c.repo}
                </span>
              )}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}
