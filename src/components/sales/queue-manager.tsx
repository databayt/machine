"use client"

// sales — "config queue": the loop's numbers and every school waiting to be sent to, in a dialog as wide as the card it was opened
// from. Bare: no header, no footer, no close icon (Escape or a click outside closes it). A row turns the same card into that
// school; Escape brings the list back where it was.
import { useRef, useState } from "react"

import { Dialog } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { Muted } from "../support/parts"
import { MorphContent, type Origin } from "../social/morph-content"
import { queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { LoopNumbers, type LoopFacts } from "./loop-numbers"
import { previewOf, type NextSend } from "./queue-pure"
import { schoolLabel } from "./school"
import { SchoolBody, type SchoolData } from "./school-dialog"

type Props = SchoolData & { sends: NextSend[]; loop: LoopFacts; /** The card "config queue" was pressed in: the dialog grows out of it. */ from?: Origin; onClose: () => void }

export function QueueManager({ sends, loop, from, onClose, ...data }: Props) {
  const { isAr, names, owners, waves } = data
  const t = tr(isAr)
  // The school itself, not its id: marking it sent takes it out of the list while its card is still open.
  const [opened, setOpened] = useState<NextSend | null>(null)
  const [closing, setClosing] = useState(false)
  // The list leaves the card while a school is open; it comes back where it was.
  const scrolled = useRef(0)
  return (
    <Dialog open onOpenChange={(o) => !o && (opened ? setOpened(null) : setClosing(true))}>
      <MorphContent label={t(opened ? slideCopy.school : slideCopy.queue)} closing={closing} onClosed={onClose} from={from} width={opened ? 390 : (from?.width ?? 688)} contentKey={opened ? opened.companyId : "list"} dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        {opened ? (
          // `onClose` is the body's way out before a formula writes into the chat box: the whole dialog goes, not just the school.
          <SchoolBody {...data} send={opened} onClose={onClose} />
        ) : (
          <div
            ref={(el) => {
              if (el) el.scrollTop = scrolled.current
            }}
            onScroll={(e) => (scrolled.current = e.currentTarget.scrollTop)}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto px-14 py-5"
          >
            <LoopNumbers {...loop} t={t} />
            {sends.length === 0 ? (
              <Muted>{t(queueCopy.empty)}</Muted>
            ) : (
              <ul aria-label={t(slideCopy.queue)} className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
                {sends.map((x) => {
                  const { name, detail } = schoolLabel(x, names, owners, t)
                  const preview = previewOf(waves, x)
                  const poster = preview?.video?.poster
                  return (
                    <li key={x.companyId}>
                      <button type="button" onClick={() => setOpened(x)} className="hover:bg-muted/50 flex w-full cursor-pointer items-start gap-3 py-3.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="line-clamp-2 text-sm leading-snug">
                            <bdi>{name}</bdi>
                          </span>
                          <span className="text-muted-foreground text-[11px]">{[detail, x.approved ? "" : t(queueCopy.waitsApproval)].filter(Boolean).join(" · ")}</span>
                        </span>
                        {/* eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export */}
                        {poster ? <img src={poster} alt="" className="bg-muted/60 size-11 shrink-0 rounded-lg object-cover" /> : null}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </MorphContent>
    </Dialog>
  )
}
