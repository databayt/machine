"use client"

// social — the post, opened: the Facebook card at real size beside its controls (dialog-controls.tsx). The only text area in the
// Marketing tabs is the one that appears here when "Edit text" is pressed, in the card where the words are.
import { XIcon } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { tr } from "@/components/chat/config"

import { AdSection } from "./ad-section"
import { DialogControls } from "./dialog-controls"
import { OutcomeView } from "./dialog-outcome"
import { copy } from "./config"
import { Thumb } from "./parts"
import { PostCard } from "./post-card"
import { MAX_TEXT, markOf, productOf, whenText } from "./pure"
import type { QueueItem } from "./types"
import { usePostDialog } from "./use-post-dialog"
import type { useQueue } from "./use-queue"
import type { Social } from "./use-social"

export function PostDialog({ item, s, q, isAr, onClose }: { item: QueueItem; s: Social; q: ReturnType<typeof useQueue>; isAr: boolean; onClose: () => void }) {
  const t = tr(isAr)
  const config = s.config as NonNullable<Social["config"]>
  const d = usePostDialog({ item, s, q, isAr, onClose })
  const product = productOf(config, item.brand)
  const name = product ? (isAr ? product.label.ar : product.label.en) : item.brand
  return (
    <Dialog open onOpenChange={(o) => !o && !d.busy && onClose()}>
      <DialogContent
        dir={isAr ? "rtl" : "ltr"}
        // Esc closes the dialog only, not the gear panel behind it (its Esc listener sits on the window).
        onEscapeKeyDown={(e) => e.stopPropagation()}
        className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-3xl"
      >
        <DialogTitle className="sr-only">{t(copy.openPost)}</DialogTitle>
        <DialogDescription className="sr-only">{name}</DialogDescription>
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <PostCard
            full
            mark={markOf(product)}
            name={name}
            when={item.when ? whenText(item.when, isAr) : t(copy.noDate)}
            channel={item.channel}
            text={d.text}
            media={d.urls}
            isAr={isAr}
            textSlot={
              d.editing ? (
                <Textarea dir="auto" autoFocus onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)} value={d.text} maxLength={MAX_TEXT} aria-label={t(copy.textLabel)} onChange={(e) => d.setTyped(e.target.value)} className="min-h-32 text-sm" />
              ) : undefined
            }
          />
          <div className="flex min-w-0 flex-col gap-3">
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
            {d.editing && d.text !== item.text ? <p className="text-muted-foreground text-xs">{t(copy.unsavedHint)}</p> : null}
            {d.outcome ? <OutcomeView o={d.outcome} channels={config.channels} isAr={isAr} /> : null}
            <DialogControls item={item} d={d} config={config} isAr={isAr} />
            <AdSection key={item.key} item={item} reload={q.reload} isAr={isAr} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
