"use client"

// social — the Facebook-style "Edit post" panel (390 px, like the phone) that replaces the card while a post's text is edited: ✕ discards,
// the text opens Add text, the media can be taken off or added to, Save keeps the text (and the media of a scheduled post). Chips, ⋯ and the
// audience pill are drawn only.
import { useState } from "react"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { ErrorLine } from "../support/parts"
import { AddText } from "./add-text"
import { copy } from "./config"
import { Chips, Dots, MediaItem, PanelFooter, PanelHeader } from "./edit-post-parts"
import type { PostMark } from "./post-card"
import type { QueueItem } from "./types"
import type { PostDialogState } from "./use-post-dialog"

const FONT = 'system-ui, -apple-system, "SF Pro", "SF Arabic", sans-serif'

export function EditPost({ item, d, mark, name, isAr }: { item: QueueItem; d: PostDialogState; mark: PostMark; name: string; isAr: boolean }) {
  const t = tr(isAr)
  const [adding, setAdding] = useState(false)
  const page = mark.name || name
  const textChanged = d.text !== item.text
  // Media goes to the server with Save only for a post that is already scheduled; a waiting post takes it on approval.
  const mediaDirty = d.mediaChanged && (item.state === "scheduled" || item.state === "paused")
  return (
    <section aria-label={t(copy.editPostTitle)} style={{ fontFamily: FONT }} className="relative flex h-[min(46rem,calc(100vh-8rem))] w-[390px] max-w-full flex-col overflow-hidden rounded-2xl border border-[#E2E5E9] bg-white text-[#080809]">
      <PanelHeader
        title={t(copy.editPostTitle)}
        start={
          <button type="button" onClick={d.discard} aria-label={t(copy.discard)} title={t(copy.discard)} className="-ms-2 grid size-8 cursor-pointer place-items-center">
            <XIcon className="size-8" strokeWidth={1.5} aria-hidden />
          </button>
        }
        end={<Dots />}
      />
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        <div className="flex items-center gap-3 px-3 pt-[11px]">
          {mark.src ? (
            // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
            <img src={mark.src} alt="" className={cn("size-[60px] shrink-0 rounded-full", mark.invert ? "bg-[#F0F2F5] object-contain p-2" : "object-cover")} />
          ) : (
            <span className="grid size-[60px] shrink-0 place-items-center rounded-full bg-[#E2E5E9] text-xl font-semibold text-[#65676B]">{[...page][0]}</span>
          )}
          <span dir="auto" className="min-w-0 truncate text-[17px] font-semibold">
            {page}
          </span>
        </div>
        <div className="mt-3">
          <Chips isAr={isAr} />
        </div>
        <button type="button" onClick={() => setAdding(true)} aria-label={t(copy.textLabel)} className="block min-h-11 w-full cursor-text px-3 pt-6 pb-3 text-start">
          <span dir="auto" className="block text-[17px] leading-[20.25px] whitespace-pre-wrap">
            {d.text}
          </span>
        </button>
        {d.urls.length ? (
          <ul className="flex flex-col gap-2" aria-label={t(copy.attachedMedia)}>
            {d.urls.map((u, i) => (
              <MediaItem key={u} url={u} first={i === 0} library={d.library} onLibrary={() => d.setLibrary(!d.library)} onDrop={() => d.dropMedia(u)} isAr={isAr} />
            ))}
          </ul>
        ) : null}
      </div>
      <PanelFooter dirty={textChanged || mediaDirty} busy={d.busy} onSave={d.saveEdit} isAr={isAr} />
      {d.error ? (
        <div className="px-3 pb-3">
          <ErrorLine error={d.error} />
        </div>
      ) : null}
      {adding ? <AddText text={d.text} onChange={d.setTyped} onDone={() => setAdding(false)} isAr={isAr} /> : null}
    </section>
  )
}
