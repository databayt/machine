"use client"

// sales — one slide of the Queue: the school and the words it will read, its film at the end. A click on the words opens the school.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { Chip } from "../social/parts"
import { copy, queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { MessageText, MessageVideo } from "./message"
import type { Preview } from "./types"

type Props = { name: string; detail: string; approved: boolean; preview: Preview | null; isAr: boolean; active: boolean; onOpen: () => void }

export function QueueSlide({ name, detail, approved, preview, isAr, active, onOpen }: Props) {
  const t = tr(isAr)
  const video = preview?.video ?? null
  return (
    <div className={cn("grid items-start gap-4", video ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1")}>
      <div role="button" tabIndex={0} aria-label={`${t(slideCopy.school)} · ${name}`} onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())} className="hover:bg-muted/40 flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl p-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
        <div className="flex items-center gap-2">
          <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-sm">{[...name][0]}</span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">
              <bdi>{name}</bdi>
            </span>
            <span className="text-muted-foreground truncate text-xs">{detail}</span>
          </div>
          <Chip tone={approved ? "ok" : "run"}>{t(approved ? slideCopy.approved : queueCopy.waitsApproval)}</Chip>
        </div>
        {preview ? <MessageText preview={preview} t={t} className="line-clamp-6" /> : <p className="text-muted-foreground text-sm">{t(copy.noPreview)}</p>}
      </div>
      {video ? <MessageVideo video={video} t={t} active={active} className="h-64" /> : null}
    </div>
  )
}
