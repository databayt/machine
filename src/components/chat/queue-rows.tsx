"use client";

// chat — the queue above the box: one row per message waiting (send now, edit, remove), and a quiet Resume when it is paused
import { PencilIcon, SendIcon, XIcon } from "lucide-react";

import { queueCopy as c } from "./queue-config";
import { type QueueItem, rowText } from "./queue-pure";

/** What the composer needs to draw and drive the queue. */
export interface QueueUi {
  rows: QueueItem[];
  paused: boolean;
  onSendNow: (id: string) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
  onResume: () => void;
}

const ICON = "flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";

export function QueueRows({ queue, busy, isAr }: { queue: QueueUi; busy: boolean; isAr: boolean }) {
  if (!queue.rows.length) return null;
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  return (
    <ul className="mb-2 flex list-none flex-col gap-1.5 px-2" aria-label={t(c.queued)}>
      {queue.rows.map((r) => (
        <li key={r.id} className="flex items-center gap-1 rounded-2xl border border-border/60 bg-muted/40 py-1 ps-3 pe-1.5 text-sm">
          <span dir="auto" className="min-w-0 flex-1 truncate text-foreground/80">
            {rowText(r.text)}
          </span>
          <button type="button" className={ICON} onClick={() => queue.onSendNow(r.id)} aria-label={t(c.sendNow)} title={t(c.sendNow)}>
            <SendIcon className="size-3.5 rtl:-scale-x-100" aria-hidden />
          </button>
          <button type="button" className={ICON} onClick={() => queue.onEdit(r.id)} aria-label={t(c.edit)} title={t(c.edit)}>
            <PencilIcon className="size-3.5" aria-hidden />
          </button>
          <button type="button" className={ICON} onClick={() => queue.onRemove(r.id)} aria-label={t(c.remove)} title={t(c.remove)}>
            <XIcon className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
      {queue.paused && !busy && (
        <li className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
          <span>{t(c.paused)}</span>
          <button type="button" onClick={queue.onResume} className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground transition-colors hover:bg-muted/70">
            {t(c.resume)}
          </button>
        </li>
      )}
    </ul>
  );
}
