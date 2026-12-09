import {
  ClapperboardIcon,
  FileIcon,
  FileTextIcon,
  ImageIcon,
  MusicIcon,
} from "lucide-react";

import type { PickKind } from "../media/kinds";
import type { copy } from "./config";

/** The circumference of the auto-start ring (r = 16). */
export const RING_C = 2 * Math.PI * 16;

/** About six lines of text before the box scrolls. */
export const MAX_HEIGHT_PX = 168;

/** The attach pickers of the + menu, in order. */
export const PICKERS: { kind: PickKind; label: keyof typeof copy; Icon: typeof FileIcon }[] = [
  { kind: "image", label: "attachImages", Icon: ImageIcon },
  { kind: "video", label: "attachVideos", Icon: ClapperboardIcon },
  { kind: "audio", label: "attachAudio", Icon: MusicIcon },
  { kind: "document", label: "attachDocs", Icon: FileTextIcon },
];

/** A row of the + menu. */
export const ROW =
  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-[15px] transition-colors hover:bg-muted disabled:opacity-50";

/** A round icon button of the box. */
export const ICON =
  "flex size-10 shrink-0 items-center justify-center rounded-full transition-colors";
