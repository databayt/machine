"use client"

// social — Publish: the composer (product, text, channels, media) with three hands, and the queue below it. Send now asks once first;
// Schedule is the approval (kun's drain sends it); Send for review hands back one signed link per channel for someone else.
import { useState } from "react"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { tr } from "@/components/chat/config"
import { emitChatResult } from "@/components/chat/result"

import { Dot, ErrorLine, Muted, Pill, useAction } from "../support/parts"
import { socialApprove, socialPublish, socialQueue, socialReview, socialSchedule } from "./actions"
import { copy } from "./config"
import { Chip, Num, ProductSelect, Thumb } from "./parts"
import { MAX_TEXT, approveBody, composerProblem, excerpt, labelOf, partialSend, postBody, scheduleIso, sortQueue, whenText } from "./pure"
import type { ChannelOutcome, QueuedVariant, ReviewResult } from "./types"
import { useLoad, type Social } from "./use-social"

type Outcome = { kind: "sent"; ok: boolean; results: ChannelOutcome[] } | { kind: "scheduled"; at: string } | { kind: "review"; review: ReviewResult }

export function PublishView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const c = s.composer
  const channels = s.config?.channels ?? []
  const queue = useLoad<QueuedVariant[]>(socialQueue, [], true)
  const act = useAction()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [when, setWhen] = useState("")
  const [problem, setProblem] = useState<string | null>(null)

  const problemText = (p: ReturnType<typeof composerProblem>) => (p === "text" ? t(copy.needText) : p === "channels" ? t(copy.needChannels) : p === "long" ? t(copy.tooLong) : null)
  /** The composer's problem, said once; true when there is none. */
  const ready = (): boolean => {
    const p = problemText(composerProblem(c))
    setProblem(p)
    return p === null
  }
  const done = (o: Outcome) => {
    setOutcome(o)
    void queue.reload()
    // The home chat learns it too: what went out, where, or when.
    const lines =
      o.kind === "sent"
        ? o.results.map((x) => `- ${x.channel}: ${x.ok ? (isAr ? "أُرسل" : "sent") : (x.error ?? (isAr ? "فشل" : "failed"))}`)
        : o.kind === "scheduled"
          ? [`- ${o.at}`]
          : (o.review.links ?? []).map((l) => `- ${l.channel}: ${l.url}`)
    const title =
      o.kind === "sent" ? (o.ok ? (isAr ? "نُشر المنشور" : "Post published") : isAr ? "فشل النشر" : "Publish failed") : o.kind === "scheduled" ? (isAr ? "جُدول المنشور" : "Post scheduled") : isAr ? "روابط المراجعة جاهزة" : "Review links ready"
    // A failed send stays in the panel (its text and error are still there); only what went out comes back to the chat.
    if (o.kind !== "sent" || o.ok) emitChatResult({ session: null, source: "social", title, body: lines.join("\n") })
  }

  const sendNow = () =>
    void act.run(async () => {
      const r = c.draftId ? await socialApprove(approveBody(c)) : await socialPublish(postBody(c))
      const results = r.results ?? []
      const ok = r.ok && results.every((x) => x.ok)
      done({ kind: "sent", ok, results })
      // Whole or partial: what landed must not go out twice. A total failure keeps the text (and the draft, which kun put back).
      if (ok || partialSend(results)) s.clearComposer()
    })
  const schedule = () => {
    if (!ready()) return
    const at = scheduleIso(when)
    if (!at) return setProblem(t(copy.needTime))
    void act.run(async () => {
      const r = c.draftId ? await socialApprove(approveBody(c, at)) : await socialSchedule(postBody(c, at))
      const results = r.results ?? []
      if (!r.ok || results.length) {
        done({ kind: "sent", ok: false, results })
        if (partialSend(results)) s.clearComposer()
        return
      }
      done({ kind: "scheduled", at: r.at ?? at })
      s.clearComposer()
      setWhen("")
    })
  }
  const review = () => {
    if (!ready()) return
    void act.run(async () => done({ kind: "review", review: await socialReview(postBody(c)) }))
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <ProductSelect products={s.config?.products ?? []} value={c.product} onChange={s.setComposerProduct} isAr={isAr} label={t(copy.product)} />
        {c.draftId ? (
          <button type="button" onClick={s.clearComposer} title={t(copy.removeDraft)} aria-label={t(copy.removeDraft)} className="w-fit cursor-pointer">
            <Chip tone="run">{t(copy.draftChip)} ×</Chip>
          </button>
        ) : null}
        <Textarea dir="auto" value={c.text} placeholder={t(copy.textPlaceholder)} aria-label={t(copy.textPlaceholder)} onChange={(e) => s.setComposerText(e.target.value)} className="min-h-28" />
        <p className="text-muted-foreground text-end text-xs">
          <Num>
            {[...c.text].length}/{MAX_TEXT}
          </Num>
        </p>

        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <legend className="sr-only">{t(copy.channels)}</legend>
          {s.available.length === 0 ? <Muted className="text-xs">{t(copy.noChannels)}</Muted> : null}
          {s.available.map((ch) => (
            <label key={ch.id} className="flex cursor-pointer items-center gap-1.5 text-sm">
              <input type="checkbox" checked={c.channels.includes(ch.id)} onChange={() => s.toggleChannel(ch.id)} className="accent-foreground size-4" />
              {labelOf(channels, ch.id, isAr)}
            </label>
          ))}
        </fieldset>

        {c.media.length ? (
          <ul className="flex flex-wrap gap-1.5" aria-label={t(copy.attached)}>
            {c.media.map((u) => (
              <li key={u} className="bg-muted relative size-14 overflow-hidden rounded-md">
                <Thumb url={u} />
                <button type="button" onClick={() => s.toggleMedia(u)} aria-label={t(copy.remove)} title={t(copy.remove)} className="bg-background/80 absolute end-0.5 top-0.5 grid size-4 cursor-pointer place-items-center rounded-full">
                  <XIcon className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="rounded-full"
            disabled={act.busy}
            onClick={() => {
              if (ready()) setConfirm(true)
            }}
          >
            {t(act.busy ? copy.sending : copy.sendNow)}
          </Button>
          <Input type="datetime-local" dir="ltr" value={when} aria-label={t(copy.when)} onChange={(e) => setWhen(e.target.value)} className="h-8 w-auto" />
          <Pill disabled={act.busy} onClick={schedule}>
            {t(copy.schedule)}
          </Pill>
          <Pill disabled={act.busy} onClick={review}>
            {t(copy.forReview)}
          </Pill>
        </div>
        <ErrorLine error={act.error ?? problem} />
      </div>

      {outcome ? <OutcomeView o={outcome} channels={channels} isAr={isAr} /> : null}

      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-xs">{t(copy.queue)}</p>
        <ErrorLine error={queue.error} />
        {queue.loaded && !queue.error && queue.data.length === 0 ? <Muted>{t(copy.noQueue)}</Muted> : null}
        <ul className="divide-foreground/10 flex flex-col divide-y">
          {sortQueue(queue.data).map((v) => (
            <li key={v.id} className="flex items-center gap-2 py-2 text-sm">
              <Chip tone={v.kind === "scheduled" ? "run" : "ok"}>{t(v.kind === "scheduled" ? copy.scheduledKind : copy.publishedKind)}</Chip>
              <span className="text-muted-foreground shrink-0 text-xs">{labelOf(channels, v.channel, isAr)}</span>
              <span dir="auto" className="min-w-0 flex-1 truncate">
                {excerpt(v.text, 90)}
              </span>
              <Num className="text-muted-foreground shrink-0 text-xs">{whenText(v.when, isAr)}</Num>
            </li>
          ))}
        </ul>
      </div>

      <Dialog open={confirm} onOpenChange={(o) => !act.busy && setConfirm(o)}>
        <DialogContent>
          <DialogTitle>{t(copy.confirmTitle)}</DialogTitle>
          <DialogDescription className="text-muted-foreground mt-1 text-sm">{t(copy.confirmHint)}</DialogDescription>
          <p dir="auto" className="bg-muted/50 mt-2 line-clamp-4 rounded-lg p-2 text-sm whitespace-pre-wrap">
            {c.text.trim()}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">{c.channels.map((id) => labelOf(channels, id, isAr)).join(" · ")}</p>
          <div className="mt-3 flex justify-end gap-2">
            <Pill variant="ghost" disabled={act.busy} onClick={() => setConfirm(false)}>
              {t(copy.cancel)}
            </Pill>
            <Pill
              variant="default"
              disabled={act.busy}
              onClick={() => {
                setConfirm(false)
                sendNow()
              }}
            >
              {t(copy.sendNow)}
            </Pill>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function OutcomeView({ o, channels, isAr }: { o: Outcome; channels: { id: string; label: { en: string; ar: string } }[]; isAr: boolean }) {
  const t = tr(isAr)
  const [copied, setCopied] = useState<string | null>(null)
  if (o.kind === "scheduled") {
    return (
      <p className="text-sm">
        {t(copy.scheduledAt)} <Num>{whenText(o.at, isAr)}</Num>
      </p>
    )
  }
  if (o.kind === "sent") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{t(o.ok ? copy.sentOk : copy.sentPartial)}</p>
        <ul className="flex flex-col gap-0.5">
          {o.results.map((r) => (
            <li key={r.channel} className="flex items-center gap-2 text-sm">
              <Dot tone={r.ok ? "ok" : "fail"} />
              <span>{labelOf(channels, r.channel, isAr)}</span>
              {r.error ? (
                <span dir="auto" className="text-destructive min-w-0 truncate text-xs">
                  {r.error}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    )
  }
  const links = o.review.links ?? []
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">
        {t(copy.reviewLinks)} · {t(o.review.delivered ? copy.reviewDelivered : copy.reviewNotDelivered)}
      </p>
      {o.review.deliveryError ? <ErrorLine error={o.review.deliveryError} /> : null}
      <ul className="flex flex-col gap-1">
        {links.map((l) => (
          <li key={l.channel} className="flex items-center gap-2 text-sm">
            <span className="shrink-0">{labelOf(channels, l.channel, isAr)}</span>
            <Num className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{l.url}</Num>
            <Pill
              onClick={() => {
                void navigator.clipboard?.writeText(l.url).then(() => setCopied(l.channel))
              }}
            >
              {t(copied === l.channel ? copy.copied : copy.copy)}
            </Pill>
          </li>
        ))}
      </ul>
    </div>
  )
}
