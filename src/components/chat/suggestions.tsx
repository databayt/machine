"use client";

import { useEffect, useState } from "react";

import {
  ActivityIcon,
  ArrowUpRightIcon,
  BadgeCheckIcon,
  BoxIcon,
  CameraIcon,
  ClapperboardIcon,
  CloudUploadIcon,
  EyeIcon,
  FileTextIcon,
  FilePlusIcon,
  FilmIcon,
  GlobeIcon,
  ImagesIcon,
  InboxIcon,
  LayoutGridIcon,
  LightbulbIcon,
  ListChecksIcon,
  MicIcon,
  PenLineIcon,
  PlayIcon,
  ScissorsIcon,
  ScrollTextIcon,
  SearchIcon,
  SendIcon,
  ShieldCheckIcon,
  VideoIcon,
  WorkflowIcon,
  WrenchIcon,
  XIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

import { copy, tr } from "./config";
import { type HomeOption, iconKey } from "./options";
import { ROWS_SPACE } from "./loading";
import { slashOptionId } from "./slash";

/** The lucide icons a formula may name (`icon` in its header), by `iconKey`; anything else falls back. */
const NAMED: Record<string, LucideIcon> = {
  play: PlayIcon,
  film: FilmIcon,
  scrolltext: ScrollTextIcon,
  clapperboard: ClapperboardIcon,
  wrench: WrenchIcon,
  activity: ActivityIcon,
  video: VideoIcon,
  penline: PenLineIcon,
  filetext: FileTextIcon,
  fileplus: FilePlusIcon,
  globe: GlobeIcon,
  lightbulb: LightbulbIcon,
  listchecks: ListChecksIcon,
  zap: ZapIcon,
  workflow: WorkflowIcon,
  camera: CameraIcon,
  images: ImagesIcon,
  inbox: InboxIcon,
  layoutgrid: LayoutGridIcon,
  mic: MicIcon,
  scissors: ScissorsIcon,
  search: SearchIcon,
  send: SendIcon,
  shieldcheck: ShieldCheckIcon,
  badgecheck: BadgeCheckIcon,
  box: BoxIcon,
  eye: EyeIcon,
  cloudupload: CloudUploadIcon,
};

/** The pack's quick actions have no icon of their own: one by what they ask for. */
const GUESSED: [RegExp, LucideIcon][] = [
  [/فحص الأدوات|tools check/i, WrenchIcon],
  [/متابعة|continue/i, PlayIcon],
  [/تعريفي|intro|film/i, ClapperboardIcon],
  [/مكتب|desk|status|جاهزية/i, ActivityIcon],
  [/فيديو|ريلز|video|reel|لقطات|screenshot/i, VideoIcon],
  [/منشور|اكتب|post|write|draft|سكربت|script/i, PenLineIcon],
  [/عرض|سعر|quote|proposal|pric/i, FileTextIcon],
  [/عملاء|مدارس|leads|find|search|ابحث/i, GlobeIcon],
];

/** The option's own icon when it names a known one, else a guess from its words, else a bulb. */
export const iconFor = (o: Pick<HomeOption, "icon" | "label" | "labelEn" | "prompt">): LucideIcon =>
  NAMED[iconKey(o.icon)] ??
  GUESSED.find(([re]) => re.test(`${o.labelEn} ${o.label} ${o.prompt ?? ""}`))?.[1] ??
  LightbulbIcon;

/**
 * The options under the empty composer: a plain list of at most three, no borders, no dividers, no
 * hover fill. The end of a row is empty until it is hovered; then a ✕ appears that clears that option.
 * A tap writes its prompt into the box to edit and send.
 *
 * While the box asks for a detail of the message, the rows are that detail's options (`transient` rows): the box's arrow
 * keys highlight one (`highlighted`, an index into `options`), and `listId` names the rows for the box's
 * `aria-activedescendant`. ✕ on such a row never hides it here: it passes over the detail, and the list changes with it.
 */
export function Suggestions({
  options,
  isAr,
  onPick,
  onDismiss,
  onEdit,
  disabled,
  highlighted = null,
  listId,
}: {
  options: HomeOption[];
  isAr: boolean;
  onPick: (option: HomeOption) => void;
  onDismiss?: (option: HomeOption) => void;
  /** A tap sends; the pencil (a sibling of the row's button, shown on hover and on focus) puts the text in the box to edit first. */
  onEdit?: (option: HomeOption) => void;
  disabled?: boolean;
  highlighted?: number | null;
  listId?: string;
}) {
  const t = tr(isAr);
  // Options the person cleared with ✕ — gone for this visit.
  const [cleared, setCleared] = useState<string[]>([]);
  const shown = options.filter((o) => !cleared.includes(o.key));
  // The rows' place is kept until the first ones come, so the box above does not jump; given up soon when there are none.
  const [waiting, setWaiting] = useState(true);
  const some = options.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setWaiting(false), some ? 0 : 1500);
    return () => clearTimeout(id);
  }, [waiting, some]);
  if (shown.length === 0) return waiting && !some ? <div aria-hidden className={ROWS_SPACE} /> : null;
  return (
    <ul id={listId} role={listId ? "listbox" : undefined} className="flex w-full flex-col">
      {shown.map((o, i) => {
        const Icon = iconFor(o);
        const on = highlighted === i;
        return (
          <li
            key={o.key}
            id={listId ? slashOptionId(listId, i) : undefined}
            role={listId ? "option" : undefined}
            aria-selected={listId ? on : undefined}
            className="group flex items-center justify-between gap-2"
          >
            <button
              type="button"
              onClick={() => onPick(o)}
              disabled={disabled}
              // The box keeps the keyboard while a row is highlighted: a click picks, it never moves the caret off the text.
              onMouseDown={listId ? (e) => e.preventDefault() : undefined}
              tabIndex={listId ? -1 : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-4 px-2 py-3.5 text-start text-[17px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50",
                on && "text-foreground",
              )}
            >
              <Icon className="size-5 shrink-0" strokeWidth={1.5} aria-hidden />
              <span dir="auto" className="truncate">
                {o.label}
              </span>
              {/* A row that opens a page or runs a tool says so with one quiet mark; a fill or a prompt has none. */}
              {o.kind === "open" && <ArrowUpRightIcon className="size-3.5 shrink-0 rtl:-scale-x-100" strokeWidth={1.5} aria-label={t(copy.optionOpens)} />}
              {o.kind === "run" && <PlayIcon className="size-3.5 shrink-0" strokeWidth={1.5} aria-label={t(copy.optionRuns)} />}
            </button>
            {onEdit && !o.transient && o.kind !== "open" && o.kind !== "run" && (o.formula || o.prompt) && (
              <button
                type="button"
                onClick={() => onEdit(o)}
                disabled={disabled}
                aria-label={`${t(copy.editInBox)}: ${o.label}`}
                title={t(copy.editInBox)}
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-0"
              >
                <PenLineIcon className="size-4" aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                // A row of the moment is taken away by its owner, so a later option with the same key shows again.
                if (!o.transient) setCleared((c) => [...c, o.key]);
                onDismiss?.(o);
              }}
              onMouseDown={listId ? (e) => e.preventDefault() : undefined}
              tabIndex={listId ? -1 : undefined}
              aria-label={isAr ? `إخفاء: ${o.label}` : `Clear: ${o.label}`}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
            >
              <XIcon className="size-4" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
