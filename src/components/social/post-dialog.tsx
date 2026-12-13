"use client"

// social — the post, opened: the Facebook card at an iPhone's width (390px, the same as the Edit post panel), its actions in the
// "…" at the card's top end (PostMenu), and under it only what an action needs next (StepPanel, dialog-controls.tsx). Pressing
// "Edit text" swaps the card for the Edit post panel (edit-post.tsx), where the words, their Add text screen and Save live.
import { useCallback, useEffect, useState } from "react"
import { XIcon } from "lucide-react"

import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { AdSection } from "./ad-section"
import { PostMenu, StepPanel } from "./dialog-controls"
import { OutcomeView } from "./dialog-outcome"
import { EditPost } from "./edit-post"
import { MorphContent } from "./morph-content"
import { copy } from "./config"
import { Thumb } from "./parts"
import { PostCard } from "./post-card"
import { markOf, productOf, whenText } from "./pure"
import type { QueueItem } from "./types"
import { usePostDialog, type Intent } from "./use-post-dialog"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"

type Props = { item: QueueItem; s: Social; q: ReturnType<typeof useQueue>; isAr: boolean; onClose: () => void; /** What it opens on (from the queue list menu): a step, or the editor. */ intent?: Intent }

/** The post in its own dialog (the queue slide, the calendar, a draft); the queue list shows PostBody inside its own card instead. */
export function PostDialog(props: Props): React.ReactElement {
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const close = useCallback(() => setClosing(true), [])
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && close()}>
      {/* Esc closes the dialog only, not the gear panel behind it (its Esc listener sits on the window). */}
      <MorphContent closing={closing} onClosed={props.onClose} width={390} contentKey={props.item.key} dir={props.isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        <PostBody {...props} onClose={close} onBusy={setBusy} />
      </MorphContent>
    </Dialog>
  )
}

export function PostBody({ item, s, q, isAr, onClose, intent, onBusy }: Props & { /** A change is on its way: the dialog stays. */ onBusy: (busy: boolean) => void }): React.ReactElement {
  const t = tr(isAr)
  const config = s.config as NonNullable<Social["config"]>
  const d = usePostDialog({ item, s, q, isAr, onClose, intent })
  const product = productOf(config, item.brand)
  const name = product ? (isAr ? product.label.ar : product.label.en) : item.brand
  useEffect(() => {
    onBusy(d.busy)
    return () => onBusy(false)
  }, [d.busy, onBusy])
  return (
    <>
      <DialogTitle className="sr-only">{t(copy.openPost)}</DialogTitle>
      <DialogDescription className="sr-only">{name}</DialogDescription>
      {d.editing ? (
        <EditPost item={item} d={d} mark={markOf(product)} name={name} isAr={isAr} />
      ) : (
        <PostCard full mark={markOf(product)} name={name} when={item.when ? whenText(item.when, isAr) : t(copy.noDate)} channel={item.channel} text={d.text} media={d.urls} isAr={isAr} action={<PostMenu item={item} d={d} config={config} isAr={isAr} />} className="rounded-none border-0 shadow-none" />
      )}
      <div className="flex min-w-0 shrink-0 flex-col gap-3 px-3 empty:hidden [&:has(>*)]:py-3">
        {d.mediaChanged ? (
          <ul className="flex flex-wrap gap-1.5" aria-label={t(copy.attachedMedia)}>
            {d.urls.map((u) => (
              <li key={u} className="bg-muted relative size-14 overflow-hidden rounded-md">
                <Thumb url={u} />
                <button type="button" onClick={() => d.dropMedia(u)} aria-label={t(copy.removeMedia)} title={t(copy.removeMedia)} className="bg-background/80 absolute end-0.5 top-0.5 grid size-4 cursor-pointer place-items-center rounded-full">
                  <XIcon className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {d.mediaChanged && item.state === "waiting" ? <p className="text-muted-foreground text-xs">{t(copy.mediaOnApprove)}</p> : null}
        {d.outcome ? <OutcomeView o={d.outcome} channels={config.channels} isAr={isAr} /> : null}
        <StepPanel item={item} d={d} isAr={isAr} />
        {d.editing ? null : <AdSection key={item.key} item={item} reload={q.reload} isAr={isAr} />}
      </div>
    </>
  )
}
