import {
  ClapperboardIcon,
  CloudIcon,
  FileIcon,
  FolderIcon,
  ImageIcon,
  LinkIcon,
  LockIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  MusicIcon,
  UserRoundIcon,
  XIcon,
} from "lucide-react";

import { mentionCopy } from "./mention-config";
import { copy } from "./config";
import type { Attachment } from "./attach";
import type { T } from "./composer-env";

/** The chips above the box: the picked repos and the attachments, each with a remove button. */
export function ComposerAttachments({ items, isAr, t, onRemove }: { items: Attachment[]; isAr: boolean; t: T; onRemove: (a: Attachment) => void }) {
  return (
    <ul
      dir={isAr ? "rtl" : "ltr"}
      className="flex flex-wrap gap-2 px-2 pb-1 pt-1"
    >
      {items.map((a) => (
        <li
          key={a.key}
          className="flex max-w-48 items-center gap-2 rounded-xl bg-muted/60 p-1 pe-1.5"
          title={a.kind === "crm" ? t(mentionCopy.crmPrivate) : undefined}
        >
          <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
            {a.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
              <img
                src={a.thumb}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            ) : a.kind === "video" ? (
              <ClapperboardIcon className="size-5" aria-hidden />
            ) : a.kind === "image" ? (
              <ImageIcon className="size-5" aria-hidden />
            ) : a.kind === "audio" ? (
              <MusicIcon className="size-5" aria-hidden />
            ) : a.kind === "folder" || a.kind === "repo" ? (
              <FolderIcon className="size-5" aria-hidden />
            ) : a.kind === "link" ? (
              <LinkIcon className="size-5" aria-hidden />
            ) : a.kind === "crm" ? (
              <UserRoundIcon className="size-5" aria-hidden />
            ) : a.kind === "cloud" ? (
              <CloudIcon className="size-5" aria-hidden />
            ) : a.kind === "session" ? (
              <MessagesSquareIcon className="size-5" aria-hidden />
            ) : a.kind === "whatsapp" ? (
              <MessageCircleIcon className="size-5" aria-hidden />
            ) : (
              <FileIcon className="size-5" aria-hidden />
            )}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs" dir="auto">
            {a.title}
          </span>
          {a.kind === "crm" && (
            <LockIcon className="size-3 shrink-0 text-muted-foreground" role="img" aria-label={t(mentionCopy.crmPrivate)} />
          )}
          <button
            type="button"
            onClick={() => onRemove(a)}
            aria-label={`${t(copy.remove)}: ${a.title}`}
            className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            <XIcon className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
