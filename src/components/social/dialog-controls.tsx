"use client"

// social — the post dialog's hands. PostMenu is the "…" at the card's top end: Edit, Pause (or Resume), Delete first, as the state allows, then the rest
// — waiting (send to, approve and schedule, send now, review, edit, media, change with Kun, reject), scheduled / paused (pause or
// resume, change time, media, edit, back to waiting, remove), failed (why it failed, back to waiting, change with Kun), published
// (open on Facebook); every post ends with Copy text, so the menu is never empty. StepPanel sits under the card and shows only what
// an action needs next: the time and its button, a confirm, the reject reasons, the media library, the failure reason (Why it
// failed), an error.
import { CheckIcon, EllipsisIcon } from "lucide-react"

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { tr } from "@/components/chat/config"

import { openExternal } from "../brainstorm/actions"
import { ErrorLine, Muted, Pill } from "../support/parts"
import { copy } from "./config"
import { MediaGrid } from "./media-grid"
import { PlatformIcon } from "./platform-icon"
import { labelOf } from "./pure"
import { canEditText, canUnschedule } from "./queue-pure"
import type { PostDialogState } from "./use-post-dialog"
import type { DismissReason, QueueItem, SocialConfig } from "./types"

const REASONS: DismissReason[] = ["hook", "two-posts", "untrue", "register", "cta", "length", "other"]

/** Whether the post's state actions apply (sending, locked and spent posts have only Copy text). */
const pressable = (item: QueueItem, d: PostDialogState): boolean => item.state === "published" || item.state === "failed" || (!(item.state === "sending" || item.locked) && !(item.state === "waiting" && d.spent))

export function PostMenu({ item, d, config, isAr }: { item: QueueItem; d: PostDialogState; config: SocialConfig; isAr: boolean }) {
  const t = tr(isAr)
  if (d.editing) return null
  const go = (fn: () => void) => () => fn()
  const media = <DropdownMenuItem onSelect={go(() => d.setLibrary(!d.library))}>{t(d.library ? copy.hideMedia : copy.addMedia)}</DropdownMenuItem>
  const copyText = <DropdownMenuItem onSelect={go(() => void navigator.clipboard?.writeText(d.text))}>{t(copy.copyText)}</DropdownMenuItem>
  const del = (step: "remove" | "reject") => (
    <DropdownMenuItem disabled={d.busy} onSelect={go(() => d.setStep(step))} className="text-destructive">
      {t(copy.deletePost)}
    </DropdownMenuItem>
  )
  const edit = <DropdownMenuItem onSelect={go(() => d.setEditing(true))}>{t(copy.editText)}</DropdownMenuItem>
  // Every menu leads with the three that matter most — Edit, Pause (or Resume), Delete — as far as the state allows; the rest follow.
  let lead: React.ReactNode = null
  let rest: React.ReactNode = null
  if (!pressable(item, d)) lead = null
  else if (item.state === "published") rest = item.url ? <DropdownMenuItem onSelect={go(() => void openExternal(item.url as string))}>{t(copy.openFacebook)}</DropdownMenuItem> : null
  else if (item.state === "failed") {
    // kun does not edit or pause a failed post: Back to waiting makes it editable again.
    lead = item.locked ? null : del("remove")
    rest = (
      <>
        {item.error ? <DropdownMenuItem onSelect={go(() => d.setStep(d.step === "why" ? "idle" : "why"))}>{t(copy.whyFailed)}</DropdownMenuItem> : null}
        {canUnschedule(item) ? <DropdownMenuItem disabled={d.busy} onSelect={go(d.unschedule)}>{t(copy.backToWaiting)}</DropdownMenuItem> : null}
        <DropdownMenuItem onSelect={go(d.changeWithKun)}>{t(copy.changeWithKun)}</DropdownMenuItem>
      </>
    )
  } else if (item.state === "scheduled" || item.state === "paused") {
    lead = (
      <>
        {canEditText(item) ? edit : null}
        {item.state === "paused" ? (
          <DropdownMenuItem disabled={d.busy} onSelect={go(d.resume)}>{t(copy.resumePost)}</DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={d.busy} onSelect={go(d.pause)}>{t(copy.pausePost)}</DropdownMenuItem>
        )}
        {del("remove")}
      </>
    )
    rest = (
      <>
        <DropdownMenuItem disabled={d.busy} onSelect={go(() => d.setStep("time"))}>{t(copy.changeTime)}</DropdownMenuItem>
        {media}
        {canUnschedule(item) ? <DropdownMenuItem disabled={d.busy} onSelect={go(d.unschedule)}>{t(copy.backToWaiting)}</DropdownMenuItem> : null}
      </>
    )
  } else {
    // Waiting: nothing is queued yet, so there is no Pause; Delete asks why (the reject reasons).
    lead = (
      <>
        {edit}
        {del("reject")}
      </>
    )
    rest = (
      <>
        {d.available.length ? <p className="text-muted-foreground px-2 py-1 text-xs">{t(copy.channelsLabel)}</p> : null}
        {d.available.map((ch) => (
          // A channel toggles in place: the menu stays open so both can be picked.
          <DropdownMenuItem key={ch.id} onSelect={(e) => (e.preventDefault(), d.toggleChannel(ch.id))} className="gap-2">
            <PlatformIcon id={ch.id} className="size-3.5" />
            <span className="flex-1">{labelOf(config.channels, ch.id, isAr)}</span>
            {d.channels.includes(ch.id) ? <CheckIcon className="size-3.5" aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
        {d.available.length ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem disabled={d.busy} onSelect={go(() => d.setStep("time"))}>{t(copy.approveSchedule)}</DropdownMenuItem>
        <DropdownMenuItem disabled={d.busy} onSelect={go(() => d.setStep("send"))}>{t(copy.sendNow)}</DropdownMenuItem>
        <DropdownMenuItem disabled={d.busy} onSelect={go(d.review)}>{t(copy.forReview)}</DropdownMenuItem>
        {media}
        <DropdownMenuItem onSelect={go(d.changeWithKun)}>{t(copy.changeWithKun)}</DropdownMenuItem>
      </>
    )
  }
  return (
    <DropdownMenu dir={isAr ? "rtl" : "ltr"}>
      <DropdownMenuTrigger aria-label={t(copy.more)} className="text-muted-foreground hover:text-foreground hover:bg-muted grid size-8 shrink-0 cursor-pointer place-items-center rounded-full outline-none">
        <EllipsisIcon className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {lead}
        {lead ? <DropdownMenuSeparator /> : null}
        {rest}
        {rest ? <DropdownMenuSeparator /> : null}
        {copyText}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TimeField({ d, isAr }: { d: PostDialogState; isAr: boolean }) {
  const t = tr(isAr)
  return <Input type="datetime-local" dir="ltr" value={d.when} aria-label={t(copy.timeLabel)} onChange={(e) => d.setWhen(e.target.value)} className="h-8 w-auto" />
}

function Confirm({ title, yes, d, onYes, isAr }: { title: string; yes: string; d: PostDialogState; onYes: () => void; isAr: boolean }) {
  const t = tr(isAr)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{title}</p>
      <div className="flex gap-2">
        <Pill variant="ghost" disabled={d.busy} onClick={() => d.setStep("idle")}>
          {t(copy.cancel)}
        </Pill>
        <Pill variant="default" disabled={d.busy} onClick={onYes}>
          {yes}
        </Pill>
      </div>
    </div>
  )
}

/** What shows under the card: nothing until an action needs a next step, a reason or an error. */
export function StepPanel({ item, d, isAr }: { item: QueueItem; d: PostDialogState; isAr: boolean }) {
  const t = tr(isAr)
  const parts: React.ReactNode[] = []
  const waiting = item.state === "waiting" && !d.spent
  const timed = item.state === "scheduled" || item.state === "paused"

  if (item.state === "sending" || (item.locked && item.state !== "failed")) parts.push(<Muted key="lock" className="text-xs">{t(copy.lockedHint)}</Muted>)
  if (item.state === "failed" && item.error && d.step === "why")
    parts.push(
      <p key="why" dir="auto" className="text-destructive text-sm">
        <span className="text-muted-foreground">{t(copy.reasonLabel)}: </span>
        {item.error}
      </p>,
    )
  if (item.state === "paused") parts.push(<p key="paused" className="text-muted-foreground text-xs">{t(copy.pausedHint)}</p>)
  if ((waiting || timed) && d.step === "time")
    parts.push(
      <div key="time" className="flex flex-wrap items-center gap-2">
        <TimeField d={d} isAr={isAr} />
        <Pill variant="default" disabled={d.busy} onClick={waiting ? () => d.approve(true) : d.saveTime}>
          {t(waiting ? copy.approveSchedule : copy.saveTime)}
        </Pill>
        <Pill variant="ghost" onClick={() => d.setStep("idle")}>
          {t(copy.cancel)}
        </Pill>
      </div>,
    )
  if (waiting && d.step === "send") parts.push(<Confirm key="send" title={`${t(copy.confirmTitle)} ${t(copy.confirmHint)}`} yes={t(copy.sendNow)} d={d} isAr={isAr} onYes={() => (d.setStep("idle"), d.approve(false))} />)
  if (waiting && d.step === "reject")
    parts.push(
      <div key="reject" className="flex flex-col gap-1">
        <p className="text-muted-foreground text-xs">{t(copy.rejectWhy)}</p>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <Pill key={r} disabled={d.busy} onClick={() => d.reject(r)}>
              {t(copy.reasons[r])}
            </Pill>
          ))}
          <Pill variant="ghost" onClick={() => d.setStep("idle")}>
            {t(copy.cancel)}
          </Pill>
        </div>
      </div>,
    )
  if ((timed || item.state === "failed") && d.step === "remove") parts.push(<Confirm key="remove" title={t(copy.removeTitle)} yes={t(copy.deletePost)} d={d} onYes={d.remove} isAr={isAr} />)
  if (timed && d.mediaChanged)
    parts.push(
      <div key="savemedia">
        <Pill variant="default" disabled={d.busy} onClick={d.saveMedia}>
          {t(copy.saveMedia)}
        </Pill>
      </div>,
    )
  if ((waiting || timed) && d.library) parts.push(<MediaGrid key="lib" product={item.brand} chosen={d.urls} onPick={(m) => d.toggleMediaUrl(m.url)} isAr={isAr} className="max-h-56 overflow-y-auto" />)
  // While the Edit post panel is open it shows the error under its footer.
  if (!d.editing && d.error) parts.push(<ErrorLine key="err" error={d.error} />)
  return parts.length ? <div className="flex flex-col gap-3">{parts}</div> : null
}
