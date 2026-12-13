"use client"

// sales — one slide of the Queue: the school and the words it will read, its film at the end. A click on the words opens the school.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { slideCopy } from "./config-queue"
import { Body } from "./channel-preview"
import { MessageVideo } from "./message"
import { fillMessage } from "./reach"
import type { Preview } from "./types"

type Props = { name: string; /** The CRM name has loaded, so it can stand in the message. */ named: boolean; preview: Preview | null; isAr: boolean; active: boolean; onOpen: () => void }

export function QueueSlide({ name, named, preview, isAr, active, onOpen }: Props) {
  const t = tr(isAr)
  const video = preview?.video ?? null
  return (
    <div className={cn("grid items-start gap-4", video ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1")}>
      <div role="button" tabIndex={0} aria-label={`${t(slideCopy.school)} · ${name}`} onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())} className="hover:bg-muted/40 flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl p-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
        <span className="truncate text-end text-sm font-medium">
          <bdi>{name}</bdi>
        </span>
        {preview ? (
          <p dir="auto" className="line-clamp-6 text-start text-sm leading-6 break-words whitespace-pre-wrap">
            <Body text={fillMessage(preview.body, { school: named ? name : undefined, video: video?.url })} t={t} />
          </p>
        ) : <p className="text-muted-foreground text-sm">{t(copy.noPreview)}</p>}
      </div>
      {video ? <MessageVideo video={video} t={t} active={active} className="h-64" /> : null}
    </div>
  )
}
