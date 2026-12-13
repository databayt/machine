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
} from "lucide-react";

import { cn } from "@/lib/utils";
import { mentionCopy } from "./mention-config";
import { copy } from "./config";
import type { Attachment } from "./attach";
import { AttachmentTile, RemoveCorner } from "./attachment-tile";
import { fileType, tileSource, type FileTone } from "./attach-view-pure";
import type { T } from "./composer-env";

const TONE: Record<FileTone, string> = {
  red: "bg-red-500",
  green: "bg-green-600",
  blue: "bg-blue-500",
  orange: "bg-orange-500",
  gray: "bg-zinc-500",
};

const ICONS: Partial<Record<Attachment["kind"], typeof FileIcon>> = {
  video: ClapperboardIcon,
  image: ImageIcon,
  audio: MusicIcon,
  folder: FolderIcon,
  repo: FolderIcon,
  link: LinkIcon,
  crm: UserRoundIcon,
  cloud: CloudIcon,
  session: MessagesSquareIcon,
  whatsapp: MessageCircleIcon,
};

/** What is above the box, as chatgpt.com draws it: pictures as square tiles, everything else as a card. */
export function ComposerAttachments({ items, isAr, t, onRemove }: { items: Attachment[]; isAr: boolean; t: T; onRemove: (a: Attachment) => void }) {
  return (
    <ul dir={isAr ? "rtl" : "ltr"} className="flex flex-wrap items-end gap-2 p-1">
      {items.map((a) => {
        const removeLabel = `${t(copy.remove)}: ${a.title}`;
        const type = a.kind === "file" ? fileType(a.ref) : null;
        const Icon = ICONS[a.kind] ?? FileIcon;
        const card = (
          <li
            key={a.key}
            className="group relative flex h-14 w-64 max-w-full items-center gap-2.5 rounded-[14px] border border-border bg-background p-2"
            title={a.kind === "crm" ? t(mentionCopy.crmPrivate) : a.title}
          >
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg text-white", TONE[type?.tone ?? "gray"])}>
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 text-start">
              <span className="block truncate text-sm font-medium" dir="auto">
                {a.title}
              </span>
              {type && <span className="block truncate text-xs text-muted-foreground">{type.label}</span>}
            </span>
            {a.kind === "crm" && (
              <LockIcon className="size-3 shrink-0 text-muted-foreground" role="img" aria-label={t(mentionCopy.crmPrivate)} />
            )}
            <RemoveCorner label={removeLabel} onClick={() => onRemove(a)} />
          </li>
        );
        const source = tileSource(a);
        if (!source) return card;
        return (
          <AttachmentTile
            key={a.key}
            source={source}
            full={a.kind === "image" && /^https?:/i.test(a.ref) ? a.ref : undefined}
            title={a.title}
            isAr={isAr}
            removeLabel={removeLabel}
            onRemove={() => onRemove(a)}
            fallback={card}
          />
        );
      })}
    </ul>
  );
}
