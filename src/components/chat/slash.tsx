"use client";

import { CircleDotIcon, ClapperboardIcon, CloudIcon, FileIcon, FolderIcon, HardDriveIcon, HomeIcon, ImageIcon, ImagesIcon, MessagesSquareIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { command as commandCopy } from "./command-config";
import { nameColumn } from "./command-pure";
import { mentionCopy } from "./mention-config";
import { trigger } from "./trigger-config";
import { copy, tr } from "./config";
import { matchSpan, type SlashEntry } from "./keywords";
import { RepoIcon } from "./repo-logo";
import { iconFor } from "./suggestions";
import { TargetLogo } from "./target-logo";

// Group 3 (an argument's completions) has no heading: the box already says what is being completed.
const GROUP = { [-1]: commandCopy.slashCommands, 0: copy.slashFormulas, 1: copy.slashPack, 2: copy.slashSkills, 3: null, 4: mentionCopy.files, 5: mentionCopy.assets, 6: mentionCopy.places, 7: mentionCopy.reposGroup, 8: mentionCopy.crmGroup, 9: trigger.modelsGroup, 10: trigger.sessionsGroup, 11: trigger.issuesGroup } as const;

/** `over`: an overlay under the box (the home, where the box sits mid-screen). `flow`: in the page right under the box, which moves up (a chat, where the box is at the bottom). */
export type MenuPlacement = "over" | "flow";

const ICON = "size-4 shrink-0 text-muted-foreground";

function PlaceIcon({ icon }: { icon?: string | null }) {
  if (icon === "home") return <HomeIcon className={ICON} aria-hidden />;
  if (icon === "computer") return <HardDriveIcon className={ICON} aria-hidden />;
  if (icon === "cloud") return <CloudIcon className={ICON} aria-hidden />;
  if (icon === "repo") return <RepoIcon className={ICON} />;
  if (icon === "cdn") return <ImagesIcon className={ICON} aria-hidden />;
  return <UsersIcon className={ICON} aria-hidden />;
}

/** The id the textarea names in `aria-activedescendant`. */
export const slashOptionId = (listId: string, i: number) => `${listId}-${i}`;

/** The height an overlay may have: from its top to the bottom of the window, or of the scrolling box it sits in. */
function fitHeight(el: HTMLElement, most: number): number {
  let bottom = window.innerHeight;
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll" || o === "hidden") {
      bottom = Math.min(bottom, p.getBoundingClientRect().bottom);
      break;
    }
  }
  return Math.min(most, Math.max(120, bottom - el.getBoundingClientRect().top - 16));
}

/** Scrolls `box` just enough to show `row` (never the page around it). */
export function keepInView(box: HTMLElement | null, row: HTMLElement | null, first = false) {
  if (!box || !row) return;
  if (first) return void (box.scrollTop = 0);
  const b = box.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  if (r.top < b.top) box.scrollTop -= b.top - r.top + 6;
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 6;
}

/**
 * The frame of the "/" and "@" menus and of the model picker. `over` sits under the box (z above the lines below it) and takes the
 * height the window has left; `flow` is part of the page under the box, with a height that leaves the chat room.
 */
export function MenuShell({ placement, isAr, tall = false, className, style, children, ref, ...rest }: { placement: MenuPlacement; isAr: boolean; /** The model picker: its title and hints need room beside the rows. */ tall?: boolean } & ComponentProps<"div">) {
  const local = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = local.current;
    if (placement !== "over" || !el) return;
    const measure = () => setFit(fitHeight(el, tall ? 440 : 320));
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [placement, tall]);
  return (
    <div
      {...rest}
      ref={(el) => {
        local.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      dir={isAr ? "rtl" : "ltr"}
      style={{ maxHeight: placement === "over" ? (fit ?? 288) : tall ? "min(27rem, 55vh)" : "min(18rem, 40vh)", ...style }}
      className={cn(
        "overflow-y-auto overscroll-contain rounded-2xl border border-border/60 bg-background p-1.5 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.25)]",
        placement === "over" ? "absolute inset-x-2 top-full z-30 mt-2" : "relative mt-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** `text` with the part `query` names in bold: no HTML, so a title can hold any characters (Arabic included). */
function Hit({ text, query }: { text: string; query: string }): ReactNode {
  const span = query ? matchSpan(text, query) : null;
  if (!span) return text;
  return (
    <>
      {text.slice(0, span[0])}
      <b className="font-semibold text-foreground">{text.slice(span[0], span[1])}</b>
      {text.slice(span[1])}
    </>
  );
}

/** The one line of a row, apart from its icon: [name] [description]. The name is `col`, a column the rows share, or as wide as it is. */
function RowText({ e, query, col }: { e: SlashEntry; query: string; col: number }) {
  if (e.kind === "note") {
    return <span className="block min-w-0 flex-1 truncate text-muted-foreground" dir="auto">{e.title}</span>;
  }
  const columned = e.kind === "command" || e.kind === "skill" || e.kind === "argument";
  // An issue leads with its number (the title follows as the description); a model's id and an issue's number are left-to-right text.
  const name = e.kind === "command" || e.kind === "skill" ? `/${e.name}` : e.kind === "issue" ? e.name : e.title;
  const desc = e.kind === "formula" || e.kind === "command" ? e.hint : e.kind === "skill" ? (e.title !== e.name ? e.title : e.hint) : e.kind === "argument" ? e.hint : e.kind === "issue" ? e.title : (e.hint ?? "");
  // A command, a path, a repo key or a folder is left-to-right text: its own isolate keeps it from flipping in an Arabic line.
  const ltr = columned || e.kind === "repo" || e.kind === "issue" || (e.kind === "path" && e.id !== `here:${e.value}`);
  const nameNode = <Hit text={name} query={query} />;
  return (
    <>
      <span className={cn("truncate", columned ? "shrink-0" : "max-w-[60%] shrink-0")} style={columned ? { width: `${col}ch` } : undefined} dir={columned ? undefined : "auto"} title={name}>
        {ltr ? <bdi dir="ltr">{nameNode}</bdi> : <bdi>{nameNode}</bdi>}
      </span>
      {desc && (
        <span className="min-w-0 flex-1 truncate text-muted-foreground" dir="auto" title={desc}>
          <Hit text={desc} query={query} />
        </span>
      )}
    </>
  );
}

/**
 * The "/" menu under the box: this department's formulas, its pack's skills, then the other skills, already filtered. One line per row:
 * the icon, the name, the description in muted text. It never takes focus (the textarea keeps it and drives the arrows); a click picks.
 * The highlighted row stays in view.
 */
export function SlashMenu({
  entries,
  index,
  isAr,
  listId,
  onPick,
  onHover,
  menuLabel,
  placement = "over",
  query = "",
}: {
  entries: SlashEntry[];
  index: number;
  isAr: boolean;
  listId: string;
  onPick: (e: SlashEntry) => void;
  onHover: (i: number) => void;
  /** The listbox's label when it is not the "/" menu's (the "@" menu). */
  menuLabel?: { en: string; ar: string };
  placement?: MenuPlacement;
  /** What was typed after "/" or "@": the part of a name or description that matches is bold. */
  query?: string;
}) {
  const t = tr(isAr);
  const box = useRef<HTMLDivElement>(null);
  const col = nameColumn(entries);
  useEffect(() => {
    keepInView(box.current, document.getElementById(slashOptionId(listId, index)), index === 0);
  }, [index, listId, entries.length]);
  return (
    <MenuShell ref={box} placement={placement} isAr={isAr} id={listId} role="listbox" aria-label={t(menuLabel ?? commandCopy.slashLabel)}>
      {entries.map((e, i) => {
        const Icon = e.kind === "formula" ? iconFor({ icon: e.icon ?? null, label: e.title, labelEn: e.title, prompt: null }) : null;
        return (
          <Fragment key={`${e.kind}:${e.id}`}>
            {(i === 0 || entries[i - 1]!.group !== e.group) && GROUP[e.group] && (
              <div className="px-3 pb-0.5 pt-1.5 text-xs font-medium text-muted-foreground">{t(GROUP[e.group]!)}</div>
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
              // mousemove, not mouseenter: rows that scroll under a still pointer must not steal the highlight from the arrows.
              onMouseMove={() => i !== index && onHover(i)}
              className={cn("flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-1.5 text-start text-[14px] leading-5", i === index && "bg-muted")}
            >
              {Icon && <Icon className={ICON} aria-hidden />}
              {e.kind === "path" && (e.dir ? <FolderIcon className={ICON} aria-hidden /> : <FileIcon className={ICON} aria-hidden />)}
              {e.kind === "place" && <PlaceIcon icon={e.icon} />}
              {e.kind === "repo" && <RepoIcon className={ICON} />}
              {e.kind === "record" && <UserRoundIcon className={ICON} aria-hidden />}
              {(e.kind === "argument" || e.kind === "model") && <TargetLogo src={e.logo} />}
              {e.kind === "session" && <MessagesSquareIcon className={ICON} aria-hidden />}
              {e.kind === "issue" && <CircleDotIcon className={ICON} aria-hidden />}
              {e.kind === "asset" &&
                (e.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a CDN thumbnail, 24px
                  <img src={e.thumb} alt="" className="size-6 shrink-0 rounded-md object-cover" />
                ) : e.hint === mentionCopy.video.en || e.hint === mentionCopy.video.ar ? (
                  <ClapperboardIcon className={ICON} aria-hidden />
                ) : (
                  <ImageIcon className={ICON} aria-hidden />
                ))}
              <RowText e={e} query={query} col={col} />
            </div>
          </Fragment>
        );
      })}
    </MenuShell>
  );
}
