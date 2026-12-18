"use client";

import { useState } from "react";
import {
  BanknoteIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ClapperboardIcon,
  CameraIcon,
  CodeXmlIcon,
  EyeIcon,
  FilmIcon,
  FlaskConicalIcon,
  GaugeIcon,
  GlobeIcon,
  HandCoinsIcon,
  HandshakeIcon,
  HeadsetIcon,
  ImageIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  ListTreeIcon,
  MegaphoneIcon,
  MicIcon,
  MicroscopeIcon,
  PaletteIcon,
  PenLineIcon,
  ScissorsIcon,
  SearchIcon,
  BriefcaseIcon,
  MonitorIcon,
  ShieldCheckIcon,
  ServerIcon,
  Share2Icon,
  SirenIcon,
  SmartphoneIcon,
  SwatchBookIcon,
  TargetIcon,
  UserSearchIcon,
  SendIcon,
  MessagesSquareIcon,
  VideoIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { copy as menuCopy } from "../menu/config";
import { tr, type Copy } from "./config";

/** Each department's mark; one not listed falls back to the briefcase. */
const DEPT_ICONS: Record<string, LucideIcon> = {
  tech: CodeXmlIcon,
  business: BriefcaseIcon,
  sales: HandCoinsIcon,
  marketing: MegaphoneIcon,
  video: ClapperboardIcon,
  image: ImageIcon,
  support: LifeBuoyIcon,
  rnd: FlaskConicalIcon,
};
export const deptIcon = (name: string): LucideIcon => DEPT_ICONS[name] ?? BriefcaseIcon;

/** Each sub-department's mark, by the name in its pack.json `subs` (every sub of every department); one not listed falls back to the tree. */
const SUB_ICONS: Record<string, LucideIcon> = {
  // business
  vision: EyeIcon,
  rhythm: WorkflowIcon,
  // image
  graphics: PaletteIcon,
  screenshots: CameraIcon,
  // marketing
  social: Share2Icon,
  content: PenLineIcon,
  brand: SwatchBookIcon,
  campaigns: TargetIcon,
  // rnd
  research: MicroscopeIcon,
  benchmark: GaugeIcon,
  curriculum: BookOpenIcon,
  // sales, in the order a customer moves
  leads: UserSearchIcon,
  outreach: SendIcon,
  chat: MessagesSquareIcon,
  deals: HandshakeIcon,
  payments: BanknoteIcon,
  jobs: BriefcaseIcon,
  // support
  desk: HeadsetIcon,
  knowledge: BookOpenIcon,
  incidents: SirenIcon,
  success: LifeBuoyIcon,
  // tech
  web: GlobeIcon,
  mobile: SmartphoneIcon,
  infra: ServerIcon,
  desktop: MonitorIcon,
  quality: ShieldCheckIcon,
  // video
  production: FilmIcon,
  voiceover: MicIcon,
  edit: ScissorsIcon,
  capture: VideoIcon,
};
export const subIcon = (name: string): LucideIcon => SUB_ICONS[name] ?? ListTreeIcon;

/** A trigger in the row under the composer: icon, label, chevron; tinted while its menu is open. */
export const trigger =
  "inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-foreground/5 hover:text-foreground disabled:opacity-50 data-[state=open]:bg-foreground/5 data-[state=open]:text-foreground";
/** A row inside a menu. */
export const row =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-sm text-foreground transition-colors hover:bg-muted";

export interface DepartmentOption {
  name: string;
  title: Copy;
}

/**
 * The `▣ Department ▾` select: the home screen's (under the chat input) and every page filter's.
 * `all` adds an "All" row first (the value `"all"`); without it the value must be one of `options`.
 */
export function DepartmentSelect({
  isAr,
  options,
  value,
  onChange,
  all,
  disabled,
}: {
  isAr: boolean;
  options: readonly DepartmentOption[];
  value: string;
  onChange: (name: string) => void;
  /** The "All" row's label; absent: no such row. */
  all?: Copy;
  disabled?: boolean;
}) {
  const t = tr(isAr);
  const [open, setOpen] = useState(false);
  const rows: DepartmentOption[] = all ? [{ name: "all", title: all }, ...options] : [...options];
  const current = rows.find((d) => d.name === value);
  if (!current) return null;
  const CurrentIcon = current.name === "all" ? LayoutGridIcon : deptIcon(current.name);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" disabled={disabled} aria-label={t(menuCopy.department)} className={trigger}>
          <CurrentIcon className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{t(current.title)}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" dir={isAr ? "rtl" : "ltr"} className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
        <ul>
          {rows.map((d) => {
            const Icon = d.name === "all" ? LayoutGridIcon : deptIcon(d.name);
            return (
              <li key={d.name}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (d.name !== value) onChange(d.name);
                  }}
                  className={cn(row)}
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex-1 truncate">{t(d.title)}</span>
                  {d.name === value && <CheckIcon className="size-4 shrink-0" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export interface MenuOption {
  key: string;
  label: string;
  icon: React.ReactNode;
  count?: number;
  /** The label is a code name (a repo, a block): read left to right. */
  ltr?: boolean;
}

/**
 * A generic `▣ Label ▾` select in the department select's style: an "All" row first (value `null`, unless `noAll`), then the
 * options with a muted count at the end; a search box above more than 8 options.
 */
export function MenuSelect({
  isAr,
  label,
  icon,
  options,
  value,
  onChange,
  allLabel,
  allIcon,
  disabled,
  noAll,
  className,
  layer,
}: {
  isAr: boolean;
  /** The trigger's aria-label. */
  label: string;
  /** The trigger's icon for the current value. */
  icon: React.ReactNode;
  options: readonly MenuOption[];
  value: string | null;
  onChange: (key: string | null) => void;
  allLabel: string;
  allIcon: React.ReactNode;
  disabled?: boolean;
  /** No "All" row: one option is always selected (a sub when its pack names a default). Absent: the row stays, as in Sessions. */
  noAll?: boolean;
  /** Added to the trigger (the gear row offsets the first one so its icon sits on the row's edge). */
  className?: string;
  /** The menu's stacking order, where it opens over a full screen or a dialog (Docs). Absent: the popover's own. */
  layer?: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = options.find((o) => o.key === value);
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const pick = (key: string | null) => {
    setOpen(false);
    setQuery("");
    if (key !== value) onChange(key);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" disabled={disabled} aria-label={label} className={cn(trigger, className)}>
          {current ? icon : allIcon}
          <span dir={current?.ltr ? "ltr" : undefined} className="truncate">{current ? current.label : allLabel}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" dir={isAr ? "rtl" : "ltr"} style={{ zIndex: layer }} className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
        {options.length > 8 && (
          <label className="mb-1.5 flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && shown[0]) pick(shown[0].key);
              }}
              placeholder={label}
              aria-label={label}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
        )}
        <ul className="max-h-64 overflow-y-auto">
          {!q && !noAll && (
            <li>
              <button type="button" onClick={() => pick(null)} className={row}>
                <span className="shrink-0 text-muted-foreground">{allIcon}</span>
                <span className="flex-1 truncate">{allLabel}</span>
                {value === null && <CheckIcon className="size-4 shrink-0" aria-hidden />}
              </button>
            </li>
          )}
          {shown.map((o) => (
            <li key={o.key}>
              <button type="button" onClick={() => pick(o.key)} className={row}>
                <span className="shrink-0 text-muted-foreground">{o.icon}</span>
                <span dir={o.ltr ? "ltr" : undefined} className="flex-1 truncate text-start">{o.label}</span>
                {o.count !== undefined && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{o.count}</span>}
                {o.key === value && <CheckIcon className="size-4 shrink-0" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
