"use client"

// social — the post dialog's hands, by state: waiting (approve, send, review, edit, change with Kun, reject), scheduled (time, edit,
// back to waiting, remove), failed (back to waiting), published (open on Facebook), sending (nothing: it is on its way).
import { cn } from "@/lib/utils"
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

function TimeField({ d, isAr }: { d: PostDialogState; isAr: boolean }) {
  const t = tr(isAr)
  return <Input type="datetime-local" dir="ltr" value={d.when} aria-label={t(copy.timeLabel)} onChange={(e) => d.setWhen(e.target.value)} className="h-8 w-auto" />
}

function Confirm({ title, yes, d, onYes, isAr }: { title: string; yes: string; d: PostDialogState; onYes: () => void; isAr: boolean }) {
  const t = tr(isAr)
  return (
    <div className="bg-muted/50 flex flex-col gap-2 rounded-xl p-3">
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

export function DialogControls({ item, d, config, isAr }: { item: QueueItem; d: PostDialogState; config: SocialConfig; isAr: boolean }) {
  const t = tr(isAr)
  const editBar = d.editing ? (
    <div className="flex gap-2">
      <Pill variant="default" disabled={d.busy} onClick={d.saveText}>
        {t(copy.saveText)}
      </Pill>
      <Pill variant="ghost" disabled={d.busy} onClick={d.discard}>
        {t(copy.discard)}
      </Pill>
    </div>
  ) : null
  const errors = <ErrorLine error={d.error} />

  if (item.state === "published") {
    return <div className="flex flex-col gap-2">{item.url ? <Pill onClick={() => void openExternal(item.url as string)}>{t(copy.openFacebook)}</Pill> : null}</div>
  }
  if (item.state === "sending" || (item.locked && item.state !== "failed")) return <Muted className="text-xs">{t(copy.lockedHint)}</Muted>

  if (item.state === "failed") {
    return (
      <div className="flex flex-col gap-2">
        {item.error ? (
          <p dir="auto" className="text-destructive text-sm">
            <span className="text-muted-foreground">{t(copy.reasonLabel)}: </span>
            {item.error}
          </p>
        ) : null}
        {canUnschedule(item) ? (
          <div>
            <Pill disabled={d.busy} onClick={d.unschedule}>
              {t(copy.backToWaiting)}
            </Pill>
          </div>
        ) : null}
        {errors}
      </div>
    )
  }

  if (item.state === "scheduled" || item.state === "paused") {
    return (
      <div className="flex flex-col gap-3">
        {item.state === "paused" ? <p className="text-muted-foreground text-xs">{t(copy.pausedHint)}</p> : null}
        {d.step === "time" ? (
          <div className="flex flex-wrap items-center gap-2">
            <TimeField d={d} isAr={isAr} />
            <Pill variant="default" disabled={d.busy} onClick={d.saveTime}>
              {t(copy.saveTime)}
            </Pill>
            <Pill variant="ghost" onClick={() => d.setStep("idle")}>
              {t(copy.cancel)}
            </Pill>
          </div>
        ) : null}
        {editBar}
        {d.step === "remove" ? (
          <Confirm title={t(copy.removeTitle)} yes={t(copy.removePost)} d={d} onYes={d.remove} isAr={isAr} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {item.state === "paused" ? (
              <Pill variant="default" disabled={d.busy} onClick={d.resume}>
                {t(copy.resumePost)}
              </Pill>
            ) : (
              <Pill disabled={d.busy} onClick={d.pause}>
                {t(copy.pausePost)}
              </Pill>
            )}
            <Pill disabled={d.busy} onClick={() => d.setStep("time")}>
              {t(copy.changeTime)}
            </Pill>
            <Pill onClick={() => d.setLibrary(!d.library)}>{t(d.library ? copy.hideMedia : copy.addMedia)}</Pill>
            {d.mediaChanged ? (
              <Pill variant="default" disabled={d.busy} onClick={d.saveMedia}>
                {t(copy.saveMedia)}
              </Pill>
            ) : null}
            {canEditText(item) && !d.editing ? <Pill onClick={() => d.setEditing(true)}>{t(copy.editText)}</Pill> : null}
            {canUnschedule(item) ? (
              <Pill disabled={d.busy} onClick={d.unschedule}>
                {t(copy.backToWaiting)}
              </Pill>
            ) : null}
            <Pill variant="ghost" disabled={d.busy} onClick={() => d.setStep("remove")}>
              {t(copy.removePost)}
            </Pill>
          </div>
        )}
        {d.library ? <MediaGrid product={item.brand} chosen={d.urls} onPick={(m) => d.toggleMediaUrl(m.url)} isAr={isAr} className="max-h-56 overflow-y-auto" /> : null}
        {errors}
      </div>
    )
  }

  // Waiting. A spent draft (sent, or sent in part) has nothing left to press: it must never go out twice.
  if (d.spent) return errors
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-muted-foreground mb-1 text-xs">{t(copy.channelsLabel)}</legend>
        {d.available.length === 0 ? <Muted className="text-xs">{t(copy.noChannels)}</Muted> : null}
        <div className="flex flex-wrap gap-2">
          {d.available.map((ch) => (
            <button key={ch.id} type="button" aria-pressed={d.channels.includes(ch.id)} onClick={() => d.toggleChannel(ch.id)} className={cn("flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-sm transition", d.channels.includes(ch.id) ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}>
              <PlatformIcon id={ch.id} className="size-3.5" />
              {labelOf(config.channels, ch.id, isAr)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <TimeField d={d} isAr={isAr} />
        <Pill variant="default" disabled={d.busy} onClick={() => d.approve(true)}>
          {t(copy.approveSchedule)}
        </Pill>
      </div>
      {editBar}
      {d.step === "send" ? (
        <Confirm title={`${t(copy.confirmTitle)} ${t(copy.confirmHint)}`} yes={t(copy.sendNow)} d={d} isAr={isAr} onYes={() => (d.setStep("idle"), d.approve(false))} />
      ) : d.step === "reject" ? (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs">{t(copy.rejectWhy)}</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <Pill key={r} disabled={d.busy} onClick={() => d.reject(r)}>
                {t(copy.reasons[r])}
              </Pill>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Pill disabled={d.busy} onClick={() => d.setStep("send")}>
            {t(copy.sendNow)}
          </Pill>
          <Pill disabled={d.busy} onClick={d.review}>
            {t(copy.forReview)}
          </Pill>
          {!d.editing ? <Pill onClick={() => d.setEditing(true)}>{t(copy.editText)}</Pill> : null}
          <Pill onClick={() => d.setLibrary(!d.library)}>{t(d.library ? copy.hideMedia : copy.addMedia)}</Pill>
          <Pill onClick={d.changeWithKun}>{t(copy.changeWithKun)}</Pill>
          <Pill variant="ghost" disabled={d.busy} onClick={() => d.setStep("reject")}>
            {t(copy.reject)}
          </Pill>
        </div>
      )}
      {d.library ? <MediaGrid product={item.brand} chosen={d.urls} onPick={(m) => d.toggleMediaUrl(m.url)} isAr={isAr} className="max-h-56 overflow-y-auto" /> : null}
      {errors}
    </div>
  )
}
