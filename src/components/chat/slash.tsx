"use client";

import { ClapperboardIcon, CloudIcon, FileIcon, FolderGitIcon, FolderIcon, HardDriveIcon, HomeIcon, ImageIcon, ImagesIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import { Fragment } from "react";

import { cn } from "@/lib/utils";
import { command as commandCopy } from "./command-config";
import { mentionCopy } from "./mention-config";
import { copy, tr } from "./config";
import type { SlashEntry } from "./keywords";
import { iconFor } from "./suggestions";

// Group 3 (an argument's completions) has no heading: the box already says what is being completed.
const GROUP = { [-1]: commandCopy.slashCommands, 0: copy.slashFormulas, 1: copy.slashPack, 2: copy.slashSkills, 3: null, 4: mentionCopy.files, 5: mentionCopy.assets, 6: mentionCopy.places, 7: mentionCopy.reposGroup, 8: mentionCopy.crmGroup } as const;

function PlaceIcon({ icon }: { icon?: string | null }) {
  const cls = "size-4 shrink-0 text-muted-foreground";
  if (icon === "home") return <HomeIcon className={cls} aria-hidden />;
  if (icon === "computer") return <HardDriveIcon className={cls} aria-hidden />;
  if (icon === "cloud") return <CloudIcon className={cls} aria-hidden />;
  if (icon === "repo") return <FolderGitIcon className={cls} aria-hidden />;
  if (icon === "cdn") return <ImagesIcon className={cls} aria-hidden />;
  return <UsersIcon className={cls} aria-hidden />;
}

/** The id the textarea names in `aria-activedescendant`. */
export const slashOptionId = (listId: string, i: number) => `${listId}-${i}`;

/**
 * The "/" menu above the input: this department's formulas, its pack's skills, then the other skills,
 * already filtered. It never takes focus (the textarea keeps it and drives the arrows); a click picks.
 */
export function SlashMenu({
  entries,
  index,
  isAr,
  listId,
  onPick,
  onHover,
  menuLabel,
}: {
  entries: SlashEntry[];
  index: number;
  isAr: boolean;
  listId: string;
  onPick: (e: SlashEntry) => void;
  onHover: (i: number) => void;
  /** The listbox's label when it is not the "/" menu's (the "@" menu). */
  menuLabel?: { en: string; ar: string };
}) {
  const t = tr(isAr);
  return (
    <div
      id={listId}
      role="listbox"
      aria-label={t(menuLabel ?? commandCopy.slashLabel)}
      dir={isAr ? "rtl" : "ltr"}
      className="absolute inset-x-2 bottom-full z-20 mb-2 max-h-72 overflow-y-auto rounded-2xl border border-border/60 bg-background p-1.5 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.25)]"
    >
      {entries.map((e, i) => {
        const Icon = e.kind === "formula" ? iconFor({ icon: e.icon ?? null, label: e.title, labelEn: e.title, prompt: null }) : null;
        return (
          <Fragment key={`${e.kind}:${e.id}`}>
            {(i === 0 || entries[i - 1]!.group !== e.group) && GROUP[e.group] && (
              <div className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">{t(GROUP[e.group]!)}</div>
            )}
            <div
              id={slashOptionId(listId, i)}
              role="option"
              aria-selected={i === index}
              // mousedown, not click: the textarea must keep focus and its caret.
              onMouseDown={(ev) => {
                ev.preventDefault();
                onPick(e);
              }}
              onMouseEnter={() => onHover(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-start text-[15px]",
                i === index && "bg-muted",
              )}
            >
              {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              {e.kind === "path" &&
                (e.dir ? (
                  <FolderIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <FileIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                ))}
              {e.kind === "place" && <PlaceIcon icon={e.icon} />}
              {e.kind === "repo" && <FolderGitIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              {e.kind === "record" && <UserRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              {e.kind === "asset" &&
                (e.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a CDN thumbnail, 24px
                  <img src={e.thumb} alt="" className="size-6 shrink-0 rounded-md object-cover" />
                ) : e.hint === mentionCopy.video.en || e.hint === mentionCopy.video.ar ? (
                  <ClapperboardIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <ImageIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                ))}
              <span className="min-w-0 flex-1">
                {/* A command or a model id is left-to-right text: its own isolate keeps it from flipping in an Arabic line. */}
                {e.kind === "note" ? (
                  <span className="block truncate text-sm text-muted-foreground" dir="auto">{e.title}</span>
                ) : e.kind === "place" || e.kind === "repo" || e.kind === "record" ? (
                  <>
                    {/* A prefix, a repo key or a folder is left-to-right text: its own isolate keeps it reading right in an Arabic line. */}
                    <span className="block truncate" dir="auto">{e.kind === "repo" ? <bdi dir="ltr">{e.title}</bdi> : e.title}</span>
                    {e.hint && <bdi dir="ltr" className="block truncate text-xs text-muted-foreground">{e.hint}</bdi>}
                  </>
                ) : e.kind === "path" || e.kind === "asset" ? (
                  <>
                    {/* A path is left-to-right text: its own isolate keeps it reading right in an Arabic line. */}
                    {e.kind === "path" && e.id !== `here:${e.value}` ? <bdi dir="ltr" className="block truncate">{e.title}</bdi> : <span className="block truncate" dir="auto">{e.title}</span>}
                    {e.hint && (
                      <bdi dir={e.kind === "path" ? "ltr" : "auto"} className="block truncate text-xs text-muted-foreground">
                        {e.hint}
                      </bdi>
                    )}
                  </>
                ) : e.kind === "command" || e.kind === "argument" ? (
                  <>
                    <bdi className="block truncate">{e.kind === "command" ? `/${e.name}` : e.title}</bdi>
                    {e.hint && (
                      <span className="block truncate text-xs text-muted-foreground" dir="auto">
                        {e.hint}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="block truncate" dir="auto">
                      {e.kind === "skill" ? `/${e.name}` : e.title}
                    </span>
                    {(e.kind === "formula" ? e.hint : e.title !== e.name ? e.title : "") && (
                      <span className="block truncate text-xs text-muted-foreground" dir="auto">
                        {e.kind === "formula" ? e.hint : e.title}
                      </span>
                    )}
                  </>
                )}
              </span>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
