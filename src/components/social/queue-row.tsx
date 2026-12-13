"use client";

// social — one row of the queue manager: the words (two lines), the state under them only when paused or failed, and the small
// thumbnail at the end. Registry pattern (registry/card.tsx): px-4 py-3.5 rows, a hairline between them in one rounded panel.
// A click opens the post's editor. A paused row is dimmed.
import { BlurImg, BlurVideo } from "@/components/atom/blur-media";
import { cn } from "@/lib/utils";

import { adChipDim, adChipLabel, adChipShown } from "./ads-pure";
import { Chip } from "./parts";
import { excerpt, isVideoUrl } from "./pure";
import { stateTone } from "./queue-pure";
import type { QueueItem } from "./types";

export function QueueRow({
  item,
  onOpen,
  stateLabel,
  label,
}: {
  item: QueueItem;
  onOpen: () => void;
  stateLabel: string;
  label: string;
}) {
  const first = item.mediaUrls[0];
  return (
    <li
      className={cn(
        "hover:bg-muted/50 flex items-center px-4 py-3.5 transition-colors",
        item.state === "paused" && "opacity-60",
      )}
    >
      <button
        type="button"
        aria-label={label}
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-6 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
      >
        <span className="flex min-w-0 max-w-[30rem] flex-1 flex-col gap-0.5">
          <span dir="auto" className="line-clamp-2 text-sm leading-snug">
            {excerpt(item.text, 200)}
          </span>
          {adChipShown(item.ad) ||
          item.state === "paused" ||
          item.state === "failed" ? (
            <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              {adChipShown(item.ad) ? (
                <span className={cn(adChipDim(item.ad) && "opacity-50")}>
                  <Chip tone="run">{adChipLabel(item.ad)}</Chip>
                </span>
              ) : null}
              {item.state === "paused" || item.state === "failed" ? (
                <Chip
                  tone={item.state === "paused" ? "run" : stateTone(item.state)}
                >
                  {stateLabel}
                </Chip>
              ) : null}
            </span>
          ) : null}
        </span>
        <span className="bg-muted/60 ms-auto grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg">
          {first ? (
            isVideoUrl(first) ? (
              <BlurVideo
                url={first}
                controls={false}
                muted
                className="pointer-events-none size-full object-cover"
              />
            ) : (
              <BlurImg
                url={first}
                className="pointer-events-none size-full object-cover"
              />
            )
          ) : null}
        </span>
      </button>
    </li>
  );
}
