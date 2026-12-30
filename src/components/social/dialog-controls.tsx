"use client"

// social — the post dialog's hands. PostMenu is the "…" at the card's top end, one word per action: the controls first (Edit, Pause or
// Resume, Time — as the state allows; a waiting post: Edit, Schedule, Send; a failed one: Edit), then the rest (platforms, Review,
// Media, Return, Reason, Rewrite), then Copy, and Delete last. StepPanel sits under the card and shows only what an action needs next: the time and
// its button, a confirm, the reject reasons, the media library, the failure reason, an error. ("Ad" brings its own section, ad-section.tsx, into view.)
import { CheckIcon, EllipsisIcon } from "lucide-react"

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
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
  const step = (x: PostDialogState["step"]) => go(() => d.setStep(d.step === x ? "idle" : x))
  const item1 = (key: string, on: () => void, word: Parameters<typeof t>[0], danger?: boolean) => (
    <DropdownMenuItem key={key} disabled={d.busy} onSelect={on} className={danger ? "text-destructive" : undefined}>
      {t(word)}
    </DropdownMenuItem>
  )
  // One word each. The controls first — Edit, Pause, Time — as far as the state allows, then the rest; Delete is always last.
  // The ad: its section under the card opens on it, or says why this post can have none. Nothing is spent from the menu.
  const ad = item1("ad", step("ad"), copy.mAd)
  let remove: React.ReactNode = null
  let lead: React.ReactNode[] = []
  let rest: React.ReactNode[] = []
  if (!pressable(item, d)) lead = []
  else if (item.state === "published") {
    if (item.url) lead.push(item1("open", go(() => void openExternal(item.url as string)), copy.mOpen))
    lead.push(ad)
  } else if (item.state === "failed") {
    // kun does not edit a failed post in place: the editor's Save returns it to waiting first (use-post-dialog).
    if (canUnschedule(item)) lead.push(item1("edit", go(() => d.setEditing(true)), copy.mEdit))
    lead.push(ad)
    remove = item1("del", step("remove"), copy.deletePost, true)
    if (item.error) rest.push(item1("why", step("why"), copy.mReason))
    if (canUnschedule(item)) rest.push(item1("ret", go(d.unschedule), copy.mReturn))
    rest.push(item1("kun", go(d.changeWithKun), copy.mRewrite))
  } else if (item.state === "scheduled" || item.state === "paused") {
    if (canEditText(item)) lead.push(item1("edit", go(() => d.setEditing(true)), copy.mEdit))
    lead.push(item.state === "paused" ? item1("res", go(d.resume), copy.mResume) : item1("pause", go(d.pause), copy.mPause))
    lead.push(item1("time", step("time"), copy.mTime), ad)
    remove = item1("del", step("remove"), copy.deletePost, true)
    rest = [item1("media", go(() => d.setLibrary(!d.library)), copy.mMedia)]
    if (canUnschedule(item)) rest.push(item1("ret", go(d.unschedule), copy.mReturn))
  } else {
    // Waiting: nothing is queued yet, so no Pause; Delete asks why (the reject reasons).
    lead = [item1("edit", go(() => d.setEditing(true)), copy.mEdit), item1("sch", step("time"), copy.mSchedule), item1("send", step("send"), copy.mSend), ad]
    remove = item1("del", step("reject"), copy.deletePost, true)
    rest = d.available.map((ch) => (
      // A platform toggles in place: the menu stays open so both can be picked.
      <DropdownMenuItem key={ch.id} onSelect={(e) => (e.preventDefault(), d.toggleChannel(ch.id))} className="gap-2">
        <PlatformIcon id={ch.id} className="size-3.5" />
        <span className="flex-1">{labelOf(config.channels, ch.id, isAr)}</span>
        {d.channels.includes(ch.id) ? <CheckIcon className="size-3.5" aria-hidden /> : null}
      </DropdownMenuItem>
    ))
    rest.push(item1("rev", go(d.review), copy.mReview), item1("media", go(() => d.setLibrary(!d.library)), copy.mMedia), item1("kun", go(d.changeWithKun), copy.mRewrite))
  }
  return (
    <DropdownMenu dir={isAr ? "rtl" : "ltr"}>
      <DropdownMenuTrigger aria-label={t(copy.more)} className="text-muted-foreground hover:text-foreground hover:bg-muted grid size-8 shrink-0 cursor-pointer place-items-center rounded-full outline-none">
        <EllipsisIcon className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {lead}
        {rest}
        {item1("copy", go(() => void navigator.clipboard?.writeText(d.text)), copy.mCopy)}
        {remove}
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
